import {
  DEFAULT_CONFIG,
  DEFAULT_DAY_TYPES,
  DEFAULT_SELF_ASSESSMENTS,
  PLANNER_SCHEMA_VERSION,
  createDefaultDayTasks,
} from '../data/defaults';
import type {
  DayPlan,
  DayTaskInstance,
  DayType,
  ISODate,
  PlannerConfig,
  PlannerState,
  RebalanceInput,
  RebalancePreview,
  ScheduleStats,
  SelfAssessment,
} from '../types/planner';
import { addDays, diffDays, enumerateDates, getTodayISO } from './dates';

function buildDayTypeMap(dayTypes: DayType[]): Map<string, DayType> {
  const map = new Map<string, DayType>();
  for (const dt of dayTypes) {
    map.set(dt.id, dt);
  }
  return map;
}

function makeFreshTasks(dayType: DayType | undefined): DayTaskInstance[] {
  if (!dayType) return [];
  return createDefaultDayTasks(dayType);
}

function adjustCMSTaskLabels(
  tasks: DayTaskInstance[],
  countForDay: number,
  defaultCmsCount: number
): DayTaskInstance[] {
  if (tasks.length === 0) return tasks;
  let changed = false;
  const next = tasks.map((task) => {
    if (countForDay === 1 && defaultCmsCount > 1) {
      const updated = task.label.replace(/\b\d+\s+CMS\s+Forms?\b/i, '1 CMS Form');
      if (updated !== task.label) {
        changed = true;
        return { ...task, label: updated };
      }
    } else if (countForDay > 1) {
      const updated = task.label.replace(
        /\b\d+\s+CMS\s+Forms?\b/i,
        `${countForDay} CMS Forms`
      );
      if (updated !== task.label) {
        changed = true;
        return { ...task, label: updated };
      }
    }
    return task;
  });
  return changed ? next : tasks;
}

/**
 * Walks dates chronologically and assigns contiguous, strictly ascending
 * `cmsRange: [start, end]` to every non-skipped day whose DayType has `cmsCount > 0`.
 * Supports `cmsCompletedOffset` / `lastRebalanceDate`, `day.skipped`, `day.cmsDone`,
 * odd `cmsTargetCount`, and clears stale `cmsRange` from non-CMS/skipped/0-done days.
 */
export function renumberCMSDays(state: PlannerState): PlannerState {
  const dayTypeMap = buildDayTypeMap(state.dayTypes);
  const allDates = enumerateDates(state.config.startDate, state.config.examDate);
  const target = Math.max(0, state.config.cmsTargetCount);
  const offset = state.config.cmsCompletedOffset ?? 0;
  const lastRebalanceDate = state.config.lastRebalanceDate;

  let cmsCursor = 1;
  let offsetApplied = false;
  if (offset !== 0 && !lastRebalanceDate) {
    cmsCursor = Math.max(1, 1 + offset);
    offsetApplied = true;
  }

  const nextDays: Record<ISODate, DayPlan> = { ...state.days };

  for (const date of allDates) {
    if (!offsetApplied && offset !== 0 && lastRebalanceDate && date >= lastRebalanceDate) {
      cmsCursor = Math.max(1, cmsCursor + offset);
      offsetApplied = true;
    }

    const existing = nextDays[date];
    if (!existing) continue;

    if (existing.skipped) {
      if (existing.cmsRange !== undefined) {
        const rest = { ...existing };
        delete rest.cmsRange;
        nextDays[date] = rest;
      }
      continue;
    }

    const dt = dayTypeMap.get(existing.dayTypeId);
    if (dt && dt.cmsCount > 0) {
      if (existing.cmsDone !== undefined && existing.cmsDone >= 0) {
        if (existing.cmsDone === 0) {
          if (existing.cmsRange !== undefined) {
            const rest = { ...existing };
            delete rest.cmsRange;
            nextDays[date] = rest;
          }
          continue;
        }
        const countForDay = existing.cmsDone;
        const startForm = cmsCursor;
        const endForm = cmsCursor + countForDay - 1;
        cmsCursor = endForm + 1;

        const updatedTasks = adjustCMSTaskLabels(
          existing.tasks,
          countForDay,
          dt.cmsCount
        );

        nextDays[date] = {
          ...existing,
          cmsRange: [startForm, endForm],
          tasks: updatedTasks,
        };
      } else {
        const remaining = target - (cmsCursor - 1);
        const countForDay =
          remaining > 0 && remaining < dt.cmsCount ? remaining : dt.cmsCount;
        const startForm = cmsCursor;
        const endForm = cmsCursor + countForDay - 1;
        cmsCursor = endForm + 1;

        const updatedTasks = adjustCMSTaskLabels(
          existing.tasks,
          countForDay,
          dt.cmsCount
        );

        nextDays[date] = {
          ...existing,
          cmsRange: [startForm, endForm],
          tasks: updatedTasks,
        };
      }
    } else if (existing.cmsRange !== undefined) {
      const rest = { ...existing };
      delete rest.cmsRange;
      nextDays[date] = rest;
    }
  }

  return {
    ...state,
    days: nextDays,
  };
}

type AssignOpenSlotFn = (
  date: ISODate,
  dayTypeId: string,
  extra?: Partial<Pick<DayPlan, 'saId' | 'saPart'>>
) => void;

/**
 * Distributes SAs across `openSlots` using pre-exam anchoring, even/backloaded
 * spacing, and consecutive-calendar-day preference for 2-day SAs.
 * Returns the set of indices in `openSlots` consumed by SAs.
 */
function placeSAsInSlots(
  openSlots: ISODate[],
  unplacedSAs: SelfAssessment[],
  config: PlannerConfig,
  assignOpenSlot: AssignOpenSlotFn
): Set<number> {
  const usedSlotIndices = new Set<number>();
  if (unplacedSAs.length === 0 || openSlots.length === 0) {
    return usedSlotIndices;
  }

  const examDate = config.examDate;
  let sasToDistribute = unplacedSAs;
  let runwayLength = openSlots.length;

  // Optionally anchor the final 1-day SA (e.g. Free 120) ~2 days before exam
  // so 1 review/rest day sits right before Exam Day.
  if (
    config.rules.anchorFinalSAToPreExam &&
    unplacedSAs.length > 0 &&
    openSlots.length >= 2
  ) {
    const lastSA = unplacedSAs[unplacedSAs.length - 1];
    if (lastSA.durationDays === 1) {
      const otherSADaysNeeded = unplacedSAs
        .slice(0, -1)
        .reduce((sum, sa) => sum + sa.durationDays, 0);

      // Prefer examDate - 2, then examDate - 3, then second-to-last open slot.
      const preferredDates = [addDays(examDate, -2), addDays(examDate, -3)];
      let anchorIdx = -1;
      for (const pref of preferredDates) {
        const idx = openSlots.indexOf(pref);
        if (idx >= otherSADaysNeeded) {
          anchorIdx = idx;
          break;
        }
      }
      if (anchorIdx === -1 && openSlots.length - 2 >= otherSADaysNeeded) {
        anchorIdx = openSlots.length - 2;
      }

      if (anchorIdx !== -1) {
        usedSlotIndices.add(anchorIdx);
        assignOpenSlot(openSlots[anchorIdx], 'sa-take', {
          saId: lastSA.id,
          saPart: 1,
        });
        sasToDistribute = unplacedSAs.slice(0, -1);
        runwayLength = anchorIdx;
      }
    }
  }

  // Distribute remaining SAs across openSlots[0 .. runwayLength - 1].
  const m = sasToDistribute.length;
  if (m > 0 && runwayLength > 0) {
    let prevEndIdx = -1;

    for (let k = 0; k < m; k++) {
      const sa = sasToDistribute[k];
      const minDaysAfter = sasToDistribute
        .slice(k + 1)
        .reduce((sum, item) => sum + item.durationDays, 0);

      const minIdx = prevEndIdx + 1;
      const hardMaxIdx = runwayLength - sa.durationDays;
      if (minIdx > hardMaxIdx) {
        continue;
      }

      const softMaxIdx = Math.max(
        minIdx,
        Math.min(hardMaxIdx, runwayLength - minDaysAfter - sa.durationDays)
      );

      const baseFraction = (k + 1) / (m + 1);
      const fraction =
        config.rules.saPlacement === 'backloaded'
          ? Math.pow(baseFraction, 0.72)
          : baseFraction;

      const rawTarget =
        Math.round(fraction * runwayLength) - (sa.durationDays === 2 ? 1 : 0);
      const clampedTarget = Math.max(minIdx, Math.min(softMaxIdx, rawTarget));

      if (sa.durationDays === 1) {
        usedSlotIndices.add(clampedTarget);
        assignOpenSlot(openSlots[clampedTarget], 'sa-take', {
          saId: sa.id,
          saPart: 1,
        });
        prevEndIdx = clampedTarget;
      } else {
        // 2-day SA: strongly prefer two consecutive calendar days in [minIdx, softMaxIdx]
        let bestIdx = -1;
        let bestDist = Infinity;

        for (let i = minIdx; i <= softMaxIdx; i++) {
          if (diffDays(openSlots[i], openSlots[i + 1]) === 1) {
            const dist = Math.abs(i - clampedTarget);
            if (dist < bestDist) {
              bestDist = dist;
              bestIdx = i;
            }
          }
        }

        const chosenIdx = bestIdx !== -1 ? bestIdx : clampedTarget;

        usedSlotIndices.add(chosenIdx);
        usedSlotIndices.add(chosenIdx + 1);
        assignOpenSlot(openSlots[chosenIdx], 'sa-take', {
          saId: sa.id,
          saPart: 1,
        });
        assignOpenSlot(openSlots[chosenIdx + 1], 'sa-review', {
          saId: sa.id,
          saPart: 2,
        });
        prevEndIdx = chosenIdx + 1;
      }
    }
  }

  return usedSlotIndices;
}

/**
 * Fills remaining study slots using `config.rules.cyclePattern` until `cmsRemaining`
 * reaches 0 (plus 1 trailing AMBOSS day if next in cycle), then `config.rules.overflowFill`.
 */
function fillStudySlotsWithCycle(
  studySlots: ISODate[],
  cmsRemainingInitial: number,
  config: PlannerConfig,
  dayTypes: DayType[],
  dayTypeMap: Map<string, DayType>,
  assignOpenSlot: AssignOpenSlotFn,
  nextDays?: Record<ISODate, DayPlan>,
  reservedRhythmDates?: Set<ISODate>
): void {
  const validCycle = config.rules.cyclePattern.filter((id) => {
    const dt = dayTypeMap.get(id);
    return dt && dt.role !== 'leave' && dt.role !== 'exam';
  });

  const fallbackCycle = ['cms-book', 'cms-book', 'amboss'].filter((id) =>
    dayTypeMap.has(id)
  );
  const effectiveCycle =
    validCycle.length > 0
      ? validCycle
      : fallbackCycle.length > 0
        ? fallbackCycle
        : [
            dayTypes.find((dt) => dt.role !== 'leave' && dt.role !== 'exam')
              ?.id ?? 'open',
          ];

  const overflowTypeId = dayTypeMap.has(config.rules.overflowFill)
    ? config.rules.overflowFill
    : dayTypeMap.has('open')
      ? 'open'
      : effectiveCycle[0];

  const hasNonAmbossInCycle = effectiveCycle.some(
    (id) => dayTypeMap.get(id)?.role !== 'amboss'
  );

  let cmsRemaining = Math.max(0, cmsRemainingInitial);
  let cycleIdx = 0;
  let trailingAmbossAllowed = cmsRemaining > 0;

  for (const date of studySlots) {
    if (cmsRemaining > 0) {
      let typeId = effectiveCycle[cycleIdx % effectiveCycle.length];
      let dt = dayTypeMap.get(typeId);

      // Avoid back-to-back duplicate AMBOSS days when an adjacent Post-SA / Leave-Bridge
      // special rhythm day already placed the exact same AMBOSS day immediately prior.
      if (
        hasNonAmbossInCycle &&
        dt?.role === 'amboss' &&
        nextDays &&
        reservedRhythmDates &&
        reservedRhythmDates.size > 0
      ) {
        const prevDate = addDays(date, -1);
        if (
          reservedRhythmDates.has(prevDate) &&
          nextDays[prevDate]?.dayTypeId === typeId
        ) {
          cycleIdx++;
          typeId = effectiveCycle[cycleIdx % effectiveCycle.length];
          dt = dayTypeMap.get(typeId);
        }
      }

      assignOpenSlot(date, typeId);
      if (dt && dt.cmsCount > 0) {
        cmsRemaining = Math.max(0, cmsRemaining - dt.cmsCount);
      }
      cycleIdx++;
    } else if (trailingAmbossAllowed) {
      const nextCycleTypeId = effectiveCycle[cycleIdx % effectiveCycle.length];
      const nextDt = dayTypeMap.get(nextCycleTypeId);
      trailingAmbossAllowed = false;
      const prevDate = addDays(date, -1);
      const prevWasSameReservedAmboss = Boolean(
        nextDt?.role === 'amboss' &&
          nextDays &&
          reservedRhythmDates?.has(prevDate) &&
          nextDays[prevDate]?.dayTypeId === nextCycleTypeId
      );
      const isCalmPreExamDay =
        config.rules.anchorFinalSAToPreExam &&
        date === addDays(config.examDate, -1);
      if (
        nextDt &&
        nextDt.role === 'amboss' &&
        !prevWasSameReservedAmboss &&
        !isCalmPreExamDay
      ) {
        assignOpenSlot(date, nextCycleTypeId);
        cycleIdx++;
      } else {
        assignOpenSlot(date, overflowTypeId);
      }
    } else {
      assignOpenSlot(date, overflowTypeId);
    }
  }
}

/**
 * Identifies dates inside consecutive multi-day leave stretches where a bridge
 * DayType should be woven in between leaves (never replacing the first or last
 * day of a consecutive leave block).
 */
export function resolveLeaveBreakBridges(
  leaveDates: ISODate[],
  startDate: ISODate,
  examDate: ISODate,
  rules: PlannerConfig['rules'],
  dayTypeMap: Map<string, DayType>
): Set<ISODate> {
  const result = new Set<ISODate>();
  const bridgeId = rules.leaveBridgeDayTypeId;
  if (!bridgeId) return result;

  const bridgeType = dayTypeMap.get(bridgeId);
  if (
    !bridgeType ||
    bridgeType.role === 'leave' ||
    bridgeType.role === 'exam' ||
    bridgeType.role === 'sa'
  ) {
    return result;
  }

  const every = Math.max(1, Math.min(3, rules.leaveBridgeEveryDays ?? 2));
  const sortedLeaves = Array.from(
    new Set(
      leaveDates.filter((d) => d >= startDate && d < examDate)
    )
  ).sort();

  if (sortedLeaves.length < 3) return result;

  // Group into consecutive calendar runs
  const runs: ISODate[][] = [];
  let currentRun: ISODate[] = [sortedLeaves[0]];
  for (let i = 1; i < sortedLeaves.length; i++) {
    if (diffDays(sortedLeaves[i - 1], sortedLeaves[i]) === 1) {
      currentRun.push(sortedLeaves[i]);
    } else {
      runs.push(currentRun);
      currentRun = [sortedLeaves[i]];
    }
  }
  runs.push(currentRun);

  for (const run of runs) {
    if (run.length < 3) continue;
    let leavesSinceBridge = 1; // index 0 always remains Leave
    for (let i = 1; i <= run.length - 2; i++) {
      if (leavesSinceBridge >= every) {
        result.add(run[i]);
        leavesSinceBridge = 0;
      } else {
        leavesSinceBridge++;
      }
    }
  }

  return result;
}

/**
 * Reserves open study slots immediately before each SA Day 1 (`preSaDayTypeId`)
 * and immediately after each 2-day SA's Day 2 (`postSaDayTypeId`).
 * Returns the number of CMS forms already covered by those reserved slots.
 */
function applySAAdjacentRhythms(
  openSlots: ISODate[],
  usedSlotIndices: Set<number>,
  nextDays: Record<ISODate, DayPlan>,
  selfAssessments: SelfAssessment[],
  config: PlannerConfig,
  dayTypeMap: Map<string, DayType>,
  assignSlot: AssignOpenSlotFn,
  reservedRhythmDates?: Set<ISODate>
): number {
  const preType = config.rules.preSaDayTypeId
    ? dayTypeMap.get(config.rules.preSaDayTypeId)
    : undefined;
  const postType = config.rules.postSaDayTypeId
    ? dayTypeMap.get(config.rules.postSaDayTypeId)
    : undefined;

  const validPre =
    preType &&
    preType.role !== 'leave' &&
    preType.role !== 'exam' &&
    preType.role !== 'sa'
      ? preType
      : undefined;
  const validPost =
    postType &&
    postType.role !== 'leave' &&
    postType.role !== 'exam' &&
    postType.role !== 'sa'
      ? postType
      : undefined;

  if (!validPre && !validPost) return 0;

  const openSlotIndexByDate = new Map<ISODate, number>();
  openSlots.forEach((d, idx) => openSlotIndexByDate.set(d, idx));

  const saMap = new Map(selfAssessments.map((sa) => [sa.id, sa]));
  let reservedCmsForms = 0;

  const placedDays = Object.values(nextDays).sort((a, b) =>
    a.date.localeCompare(b.date)
  );

  // 1. Pre-SA day: immediately before each SA's Day 1
  if (validPre) {
    for (const day of placedDays) {
      if (day.skipped || !day.saId || (day.saPart ?? 1) !== 1) continue;
      const preDate = addDays(day.date, -1);
      const slotIdx = openSlotIndexByDate.get(preDate);
      if (slotIdx !== undefined && !usedSlotIndices.has(slotIdx)) {
        usedSlotIndices.add(slotIdx);
        assignSlot(preDate, validPre.id);
        reservedRhythmDates?.add(preDate);
        if (validPre.cmsCount > 0) reservedCmsForms += validPre.cmsCount;
      }
    }
  }

  // 2. Post-SA day (2-day SAs only): immediately after Day 2
  if (validPost) {
    for (const day of placedDays) {
      if (day.skipped || !day.saId || day.saPart !== 2) continue;
      const sa = saMap.get(day.saId);
      if (!sa || sa.durationDays !== 2) continue;
      const postDate = addDays(day.date, 1);
      const slotIdx = openSlotIndexByDate.get(postDate);
      if (slotIdx !== undefined && !usedSlotIndices.has(slotIdx)) {
        usedSlotIndices.add(slotIdx);
        assignSlot(postDate, validPost.id);
        reservedRhythmDates?.add(postDate);
        if (validPost.cmsCount > 0) reservedCmsForms += validPost.cmsCount;
      }
    }
  }

  return reservedCmsForms;
}

function getPrimaryCmsPerDay(state: PlannerState, dayTypeMap: Map<string, DayType>): number {
  for (const id of state.config.rules.cyclePattern) {
    const dt = dayTypeMap.get(id);
    if (dt && dt.cmsCount > 0) {
      return dt.cmsCount;
    }
  }
  const cmsBook = dayTypeMap.get('cms-book');
  if (cmsBook && cmsBook.cmsCount > 0) return cmsBook.cmsCount;
  const anyCms = state.dayTypes.find((dt) => dt.cmsCount > 0);
  return anyCms ? anyCms.cmsCount : 2;
}

/**
 * Auto-spreads SAs, CMS + AMBOSS study rhythm, and overflow review days across
 * `[config.startDate, config.examDate]`, respecting leave days, exam day, and
 * (unless `ignorePins: true`) pinned/completed/skipped/logged days.
 */
export function autoSpreadSchedule(
  state: PlannerState,
  options?: { ignorePins?: boolean }
): PlannerState {
  const ignorePins = options?.ignorePins ?? false;
  const { config, dayTypes, selfAssessments } = state;
  const dayTypeMap = buildDayTypeMap(dayTypes);
  const allDates = enumerateDates(config.startDate, config.examDate);

  if (allDates.length === 0) {
    return { ...state, days: {} };
  }

  const examDate = config.examDate;
  const leaveSet = new Set<ISODate>(
    config.leaveDates.filter((d) => d !== examDate)
  );
  const leaveBridgeDates = resolveLeaveBreakBridges(
    config.leaveDates,
    config.startDate,
    examDate,
    config.rules,
    dayTypeMap
  );
  const leaveBridgeType = config.rules.leaveBridgeDayTypeId
    ? dayTypeMap.get(config.rules.leaveBridgeDayTypeId)
    : undefined;

  const nextDays: Record<ISODate, DayPlan> = {};
  const pinnedSAIds = new Set<string>();
  let pinnedCmsForms = 0;

  // Step 1: Place Exam, Leave (including optional multi-day leave bridges), and preserved Pinned/Logged days.
  const openSlots: ISODate[] = [];

  for (const date of allDates) {
    const existing = state.days[date];

    if (date === examDate) {
      const examType = dayTypeMap.get('exam');
      nextDays[date] = {
        date,
        dayTypeId: 'exam',
        pinned: true,
        completed: existing?.completed ?? false,
        tasks:
          existing && existing.dayTypeId === 'exam' && existing.tasks.length > 0
            ? existing.tasks
            : makeFreshTasks(examType),
        note: existing?.note ?? '',
      };
      continue;
    }

    if (leaveSet.has(date)) {
      if (
        !ignorePins &&
        existing &&
        existing.inLeaveBreak &&
        (existing.pinned ||
          existing.completed ||
          existing.skipped ||
          existing.cmsDone !== undefined)
      ) {
        nextDays[date] = { ...existing };
        if (!existing.skipped) {
          const dt = dayTypeMap.get(existing.dayTypeId);
          if (dt && dt.cmsCount > 0) {
            pinnedCmsForms +=
              existing.cmsDone !== undefined
                ? existing.cmsDone
                : existing.cmsRange
                  ? existing.cmsRange[1] - existing.cmsRange[0] + 1
                  : dt.cmsCount;
          }
        }
        continue;
      }

      if (leaveBridgeDates.has(date) && leaveBridgeType) {
        nextDays[date] = {
          date,
          dayTypeId: leaveBridgeType.id,
          pinned: false,
          completed: false,
          inLeaveBreak: true,
          tasks: makeFreshTasks(leaveBridgeType),
          note: existing?.note ?? '',
        };
        if (leaveBridgeType.cmsCount > 0) {
          pinnedCmsForms += leaveBridgeType.cmsCount;
        }
        continue;
      }

      const leaveType = dayTypeMap.get('leave');
      nextDays[date] = {
        date,
        dayTypeId: 'leave',
        pinned: false,
        completed: false,
        tasks:
          existing && existing.dayTypeId === 'leave'
            ? existing.tasks
            : makeFreshTasks(leaveType),
        note: existing?.note ?? '',
      };
      continue;
    }

    if (
      !ignorePins &&
      existing &&
      (existing.pinned ||
        existing.completed ||
        existing.skipped ||
        existing.cmsDone !== undefined)
    ) {
      nextDays[date] = { ...existing };
      if (!existing.skipped) {
        if (existing.saId) {
          pinnedSAIds.add(existing.saId);
        }
        const dt = dayTypeMap.get(existing.dayTypeId);
        if (dt && dt.cmsCount > 0) {
          pinnedCmsForms +=
            existing.cmsDone !== undefined
              ? existing.cmsDone
              : existing.cmsRange
                ? existing.cmsRange[1] - existing.cmsRange[0] + 1
                : dt.cmsCount;
        }
      }
      continue;
    }

    openSlots.push(date);
  }

  const assignOpenSlot: AssignOpenSlotFn = (date, dayTypeId, extra) => {
    const existing = state.days[date];
    const dt = dayTypeMap.get(dayTypeId);
    const plan: DayPlan = {
      date,
      dayTypeId,
      pinned: false,
      completed: false,
      tasks: makeFreshTasks(dt),
      note: existing?.note ?? '',
    };
    if (extra?.saId !== undefined) {
      plan.saId = extra.saId;
    }
    if (extra?.saPart !== undefined) {
      plan.saPart = extra.saPart;
    }
    nextDays[date] = plan;
  };

  // Step 2: Place Self Assessments not already placed on preserved days.
  const unplacedSAs = selfAssessments.filter(
    (sa) => !pinnedSAIds.has(sa.id) && (ignorePins || !sa.completed)
  );
  const usedSlotIndices = placeSAsInSlots(
    openSlots,
    unplacedSAs,
    config,
    assignOpenSlot
  );

  // Step 2b: Apply optional Pre-SA and Post-SA (2-day SA) adjacent day rhythms.
  const reservedRhythmDates = new Set<ISODate>(leaveBridgeDates);
  const adjacentCmsForms = applySAAdjacentRhythms(
    openSlots,
    usedSlotIndices,
    nextDays,
    selfAssessments,
    config,
    dayTypeMap,
    assignOpenSlot,
    reservedRhythmDates
  );

  // Step 3: Fill remaining open slots with the study rhythm cycle, then overflow fill.
  const studySlots = openSlots.filter((_, idx) => !usedSlotIndices.has(idx));
  const cmsOffset = ignorePins ? 0 : (config.cmsCompletedOffset ?? 0);
  const cmsRemaining = Math.max(
    0,
    config.cmsTargetCount - pinnedCmsForms - adjacentCmsForms - cmsOffset
  );

  fillStudySlotsWithCycle(
    studySlots,
    cmsRemaining,
    config,
    dayTypes,
    dayTypeMap,
    assignOpenSlot,
    nextDays,
    reservedRhythmDates
  );

  let nextConfig = config;
  if (ignorePins) {
    nextConfig = { ...config };
    delete nextConfig.cmsCompletedOffset;
    delete nextConfig.lastRebalanceDate;
  }

  return renumberCMSDays({
    ...state,
    config: nextConfig,
    days: nextDays,
  });
}

/**
 * Rebalances the schedule from `input.fromDate` onward while preserving past history
 * (`date < fromDate`), applying past-day recap updates, syncing SA completion,
 * computing `cmsCompletedOffset` for off-schedule/override CMS progress, and
 * redistributing remaining SAs (including mid-2-day-SA carry-over) and remaining CMS
 * forms across open future study days.
 */
export function rebalanceSchedule(
  state: PlannerState,
  input: RebalanceInput
): PlannerState {
  const { config, dayTypes } = state;
  const dayTypeMap = buildDayTypeMap(dayTypes);
  const allDates = enumerateDates(config.startDate, config.examDate);

  if (allDates.length === 0) {
    return { ...state, days: {} };
  }

  const examDate = config.examDate;
  const fromDate: ISODate =
    diffDays(config.startDate, input.fromDate) < 0
      ? config.startDate
      : diffDays(input.fromDate, examDate) < 0
        ? examDate
        : input.fromDate;

  const completedSAIdSet = new Set(input.completedSAIds);
  const nextSelfAssessments: SelfAssessment[] = state.selfAssessments.map((sa) => ({
    ...sa,
    completed: completedSAIdSet.has(sa.id),
  }));
  const saMap = new Map<string, SelfAssessment>(
    nextSelfAssessments.map((sa) => [sa.id, sa])
  );

  const targetCms = Math.max(
    0,
    input.cmsTargetCount !== undefined ? input.cmsTargetCount : config.cmsTargetCount
  );

  const leaveSet = new Set<ISODate>(
    config.leaveDates.filter((d) => d !== examDate)
  );
  const leaveBridgeDates = resolveLeaveBreakBridges(
    config.leaveDates,
    config.startDate,
    examDate,
    config.rules,
    dayTypeMap
  );
  const leaveBridgeType = config.rules.leaveBridgeDayTypeId
    ? dayTypeMap.get(config.rules.leaveBridgeDayTypeId)
    : undefined;

  const nextDays: Record<ISODate, DayPlan> = {};
  let pastCmsAccounted = 0;
  const part1CompletedInPastSAIds = new Set<string>();
  const pinnedFutureSAIds = new Set<string>();
  const pinnedFuturePart2SAIds = new Set<string>();
  let pinnedFutureCmsForms = 0;
  const openFutureSlots: ISODate[] = [];

  for (const date of allDates) {
    const existing = state.days[date];

    if (date === examDate) {
      const examType = dayTypeMap.get('exam');
      nextDays[date] = {
        date,
        dayTypeId: 'exam',
        pinned: true,
        completed: existing?.completed ?? false,
        tasks:
          existing && existing.dayTypeId === 'exam' && existing.tasks.length > 0
            ? existing.tasks
            : makeFreshTasks(examType),
        note: existing?.note ?? '',
      };
      continue;
    }

    if (leaveSet.has(date)) {
      const isPastLeaveBridge =
        date < fromDate &&
        existing &&
        existing.inLeaveBreak &&
        existing.dayTypeId !== 'leave';

      if (!isPastLeaveBridge) {
        if (date >= fromDate) {
          if (input.keepPinnedFuture && existing && existing.pinned) {
            nextDays[date] = { ...existing };
            if (!existing.skipped) {
              const dt = dayTypeMap.get(existing.dayTypeId);
              if (dt && dt.cmsCount > 0) {
                pinnedFutureCmsForms +=
                  existing.cmsDone !== undefined
                    ? existing.cmsDone
                    : existing.cmsRange
                      ? existing.cmsRange[1] - existing.cmsRange[0] + 1
                      : dt.cmsCount;
              }
            }
            continue;
          }

          if (leaveBridgeDates.has(date) && leaveBridgeType) {
            nextDays[date] = {
              date,
              dayTypeId: leaveBridgeType.id,
              pinned: false,
              completed: false,
              inLeaveBreak: true,
              tasks: makeFreshTasks(leaveBridgeType),
              note: existing?.note ?? '',
            };
            if (leaveBridgeType.cmsCount > 0) {
              pinnedFutureCmsForms += leaveBridgeType.cmsCount;
            }
            continue;
          }
        }

        const leaveType = dayTypeMap.get('leave');
        nextDays[date] = {
          date,
          dayTypeId: 'leave',
          pinned: false,
          completed: false,
          tasks:
            existing && existing.dayTypeId === 'leave'
              ? existing.tasks
              : makeFreshTasks(leaveType),
          note: existing?.note ?? '',
        };
        continue;
      }
    }

    // Past days (< fromDate): NEVER overwritten with future work!
    if (date < fromDate) {
      const baseDay: DayPlan = existing
        ? { ...existing }
        : {
            date,
            dayTypeId: 'open',
            pinned: false,
            completed: false,
            tasks: makeFreshTasks(dayTypeMap.get('open')),
            note: '',
          };
      const dt = dayTypeMap.get(baseDay.dayTypeId);
      const update = input.pastDayUpdates[date];

      if (update) {
        if (update.status === 'done') {
          baseDay.completed = true;
          baseDay.skipped = false;
          delete baseDay.cmsDone;
        } else if (update.status === 'partial') {
          baseDay.completed = true;
          baseDay.skipped = false;
          baseDay.cmsDone = Math.max(0, update.cmsDone ?? 1);
        } else if (update.status === 'skipped') {
          baseDay.completed = false;
          baseDay.skipped = true;
          delete baseDay.cmsDone;
          delete baseDay.cmsRange;
          if (baseDay.saId && !completedSAIdSet.has(baseDay.saId)) {
            delete baseDay.saId;
            delete baseDay.saPart;
          }
        }
      } else {
        // Not explicitly in pastDayUpdates: handle uncompleted SA or unlogged CMS
        if (baseDay.saId && !completedSAIdSet.has(baseDay.saId)) {
          const sa = saMap.get(baseDay.saId);
          const isCompletedPart1OfTwoDaySA =
            baseDay.completed &&
            !baseDay.skipped &&
            baseDay.saPart === 1 &&
            sa?.durationDays === 2;

          if (!isCompletedPart1OfTwoDaySA && !baseDay.completed) {
            delete baseDay.saId;
            delete baseDay.saPart;
            baseDay.skipped = true;
            delete baseDay.cmsDone;
            delete baseDay.cmsRange;
          }
        }

        if (
          !baseDay.completed &&
          !baseDay.skipped &&
          dt &&
          dt.cmsCount > 0 &&
          baseDay.cmsDone === undefined
        ) {
          baseDay.cmsDone = 0;
          delete baseDay.cmsRange;
        }
      }

      // Check for mid-2-day-SA carry-over (Day 1 done in past, SA not yet completed)
      if (
        !baseDay.skipped &&
        baseDay.completed &&
        baseDay.saId &&
        !completedSAIdSet.has(baseDay.saId) &&
        baseDay.saPart === 1
      ) {
        const sa = saMap.get(baseDay.saId);
        if (sa && sa.durationDays === 2) {
          part1CompletedInPastSAIds.add(baseDay.saId);
        }
      }

      // Account for past CMS forms
      if (!baseDay.skipped && dt && dt.cmsCount > 0) {
        if (baseDay.cmsDone !== undefined) {
          pastCmsAccounted += Math.max(0, baseDay.cmsDone);
        } else if (baseDay.completed) {
          pastCmsAccounted += dt.cmsCount;
        }
      }

      nextDays[date] = baseDay;
      continue;
    }

    // Future days (>= fromDate and < examDate)
    if (input.keepPinnedFuture && existing && existing.pinned) {
      nextDays[date] = { ...existing };
      if (!existing.skipped) {
        if (existing.saId) {
          if (existing.saPart === 2) {
            pinnedFuturePart2SAIds.add(existing.saId);
          } else {
            pinnedFutureSAIds.add(existing.saId);
          }
        }
        const dt = dayTypeMap.get(existing.dayTypeId);
        if (dt && dt.cmsCount > 0) {
          pinnedFutureCmsForms +=
            existing.cmsDone !== undefined
              ? existing.cmsDone
              : existing.cmsRange
                ? existing.cmsRange[1] - existing.cmsRange[0] + 1
                : dt.cmsCount;
        }
      }
      continue;
    }

    openFutureSlots.push(date);
  }

  const rawOffset = input.cmsDoneTotal - pastCmsAccounted;
  const nextConfig: PlannerConfig = {
    ...config,
    cmsTargetCount: targetCms,
    lastRebalanceDate: fromDate,
  };
  if (rawOffset !== 0) {
    nextConfig.cmsCompletedOffset = rawOffset;
  } else {
    delete nextConfig.cmsCompletedOffset;
  }

  const assignFutureSlot: AssignOpenSlotFn = (date, dayTypeId, extra) => {
    const existing = state.days[date];
    const dt = dayTypeMap.get(dayTypeId);
    const plan: DayPlan = {
      date,
      dayTypeId,
      pinned: false,
      completed: false,
      tasks: makeFreshTasks(dt),
      note: existing?.note ?? '',
    };
    if (extra?.saId !== undefined) {
      plan.saId = extra.saId;
    }
    if (extra?.saPart !== undefined) {
      plan.saPart = extra.saPart;
    }
    nextDays[date] = plan;
  };

  // Step 1: Place mid-2-day-SA Day 2 carry-overs on the very first open future slots
  const carryOverUsedIndices = new Set<number>();
  let nextCarrySlotIdx = 0;
  for (const sa of nextSelfAssessments) {
    if (
      !sa.completed &&
      part1CompletedInPastSAIds.has(sa.id) &&
      !pinnedFuturePart2SAIds.has(sa.id)
    ) {
      if (nextCarrySlotIdx < openFutureSlots.length) {
        carryOverUsedIndices.add(nextCarrySlotIdx);
        assignFutureSlot(openFutureSlots[nextCarrySlotIdx], 'sa-review', {
          saId: sa.id,
          saPart: 2,
        });
        nextCarrySlotIdx++;
      }
    }
  }

  // Step 2: Distribute remaining uncompleted SAs across the remaining open future slots
  const slotsAfterCarryOver = openFutureSlots.filter(
    (_, idx) => !carryOverUsedIndices.has(idx)
  );
  const remainingSAs = nextSelfAssessments.filter(
    (sa) =>
      !sa.completed &&
      !pinnedFutureSAIds.has(sa.id) &&
      !part1CompletedInPastSAIds.has(sa.id)
  );
  const saUsedIndices = placeSAsInSlots(
    slotsAfterCarryOver,
    remainingSAs,
    nextConfig,
    assignFutureSlot
  );

  // Step 2b: Apply optional Pre-SA and Post-SA (2-day SA) adjacent day rhythms.
  const reservedRhythmDates = new Set<ISODate>(leaveBridgeDates);
  const adjacentCmsForms = applySAAdjacentRhythms(
    slotsAfterCarryOver,
    saUsedIndices,
    nextDays,
    nextSelfAssessments,
    nextConfig,
    dayTypeMap,
    assignFutureSlot,
    reservedRhythmDates
  );

  // Step 3: Fill remaining open future slots with study cycle + overflow
  const futureStudySlots = slotsAfterCarryOver.filter(
    (_, idx) => !saUsedIndices.has(idx)
  );
  const cmsRemaining = Math.max(
    0,
    targetCms - input.cmsDoneTotal - pinnedFutureCmsForms - adjacentCmsForms
  );

  fillStudySlotsWithCycle(
    futureStudySlots,
    cmsRemaining,
    nextConfig,
    dayTypes,
    dayTypeMap,
    assignFutureSlot,
    nextDays,
    reservedRhythmDates
  );

  return renumberCMSDays({
    ...state,
    config: nextConfig,
    selfAssessments: nextSelfAssessments,
    days: nextDays,
  });
}

/**
 * Runs a dry-run `rebalanceSchedule` and computes exact forward-looking projections
 * and shortfall metrics for dates `>= fromDate` and `< examDate`.
 */
export function previewRebalance(
  state: PlannerState,
  input: RebalanceInput
): RebalancePreview {
  const next = rebalanceSchedule(state, input);
  const dayTypeMap = buildDayTypeMap(next.dayTypes);
  const fromDate = next.config.lastRebalanceDate ?? input.fromDate;
  const examDate = next.config.examDate;
  const targetCms = next.config.cmsTargetCount;
  const cmsRemaining = Math.max(0, targetCms - input.cmsDoneTotal);
  const cmsPerDay = getPrimaryCmsPerDay(next, dayTypeMap);
  const cmsDaysNeeded = cmsRemaining > 0 ? Math.ceil(cmsRemaining / cmsPerDay) : 0;

  const leaveSet = new Set<ISODate>(
    next.config.leaveDates.filter((d) => d !== examDate)
  );
  const allDates = enumerateDates(next.config.startDate, examDate);

  // Identify 2-day SAs that already completed Day 1 in the past
  const part1PastDoneSAIds = new Set<string>();
  for (const date of allDates) {
    if (date >= fromDate) break;
    const day = next.days[date];
    if (day && !day.skipped && day.completed && day.saId && day.saPart === 1) {
      part1PastDoneSAIds.add(day.saId);
    }
  }

  let remainingStudyDays = 0;
  let ambossDaysProjected = 0;
  let bufferDaysProjected = 0;
  let futureSaDaysScheduled = 0;

  for (const date of allDates) {
    if (date < fromDate || date === examDate) continue;
    const day = next.days[date];
    const dt = day ? dayTypeMap.get(day.dayTypeId) : undefined;
    const isLeave = dt ? dt.role === 'leave' : leaveSet.has(date);
    if (isLeave || day?.skipped) continue;

    remainingStudyDays++;

    if (dt) {
      if (dt.role === 'sa') {
        futureSaDaysScheduled++;
      } else if (dt.role === 'amboss') {
        ambossDaysProjected++;
      } else if (dt.role === 'custom' && dt.cmsCount === 0) {
        bufferDaysProjected++;
      }
    }
  }

  const uncompletedSAs = next.selfAssessments.filter((sa) => !sa.completed);
  const saRemainingCount = uncompletedSAs.length;
  const saDaysNeeded = uncompletedSAs.reduce((sum, sa) => {
    if (sa.durationDays === 2 && part1PastDoneSAIds.has(sa.id)) {
      return sum + 1;
    }
    return sum + sa.durationDays;
  }, 0);

  const nextStats = computeScheduleStats(next);
  const unplacedSAsCount = nextStats.unplacedSAs.length;
  const cmsShortfall = nextStats.cmsShortfall;

  let shortfallDays = 0;
  if (unplacedSAsCount > 0 || cmsShortfall > 0) {
    const unplacedSADays = Math.max(0, saDaysNeeded - futureSaDaysScheduled);
    const unscheduledCmsDays =
      cmsShortfall > 0 ? Math.ceil(cmsShortfall / cmsPerDay) : 0;
    shortfallDays = Math.max(
      unplacedSADays + unscheduledCmsDays,
      saDaysNeeded + cmsDaysNeeded - remainingStudyDays
    );
  }

  return {
    fromDate,
    remainingStudyDays,
    cmsRemaining,
    cmsDaysNeeded,
    saRemainingCount,
    saDaysNeeded,
    ambossDaysProjected,
    bufferDaysProjected,
    shortfallDays,
    unplacedSAsCount,
    cmsShortfall,
  };
}

/**
 * Computes summary statistics across the configured study timeline.
 */
export function computeScheduleStats(state: PlannerState): ScheduleStats {
  const { config, dayTypes, selfAssessments, days } = state;
  const dayTypeMap = buildDayTypeMap(dayTypes);
  const allDates = enumerateDates(config.startDate, config.examDate);
  const todayISO = getTodayISO();

  let leaveDaysCount = 0;
  let studyDaysAvailable = 0;
  let cmsScheduledForms = 0;
  let cmsCompletedForms = 0;
  let cmsDaysCount = 0;
  let saDaysScheduled = 0;
  let ambossDaysCount = 0;
  let reviewDaysCount = 0;
  let completedDaysCount = 0;
  let skippedDaysCount = 0;
  let remainingStudyDays = 0;
  let unloggedPastDaysCount = 0;

  const scheduledSAIds = new Set<string>();

  for (const date of allDates) {
    const day = days[date];
    const dt = day ? dayTypeMap.get(day.dayTypeId) : undefined;
    const isExam = date === config.examDate || dt?.role === 'exam';
    const isLeave =
      !isExam && (dt ? dt.role === 'leave' : config.leaveDates.includes(date));

    if (isLeave) {
      leaveDaysCount++;
      continue;
    }

    if (!isExam) {
      studyDaysAvailable++;
    }

    if (!isExam && date >= todayISO && !day?.skipped) {
      remainingStudyDays++;
    }

    if (!day) continue;

    if (!isExam && day.skipped) {
      skippedDaysCount++;
      continue;
    }

    if (
      !isExam &&
      date < todayISO &&
      !day.completed &&
      !day.skipped &&
      day.cmsDone === undefined &&
      !(day.dayTypeId === 'open' && day.tasks.length === 0)
    ) {
      unloggedPastDaysCount++;
    }

    if (day.completed && !isExam) {
      completedDaysCount++;
    }

    if (day.saId) {
      scheduledSAIds.add(day.saId);
    }

    if (dt) {
      if (dt.cmsCount > 0) {
        const formsOnDay =
          day.cmsDone !== undefined
            ? day.cmsDone
            : day.cmsRange
              ? day.cmsRange[1] - day.cmsRange[0] + 1
              : dt.cmsCount;
        if (formsOnDay > 0) {
          cmsDaysCount++;
          cmsScheduledForms += formsOnDay;
        }
        if (day.cmsDone !== undefined) {
          cmsCompletedForms += day.cmsDone;
        } else if (day.completed) {
          cmsCompletedForms += formsOnDay;
        }
      }
      if (dt.role === 'sa') {
        saDaysScheduled++;
      }
      if (dt.role === 'amboss') {
        ambossDaysCount++;
      }
      if (dt.role === 'custom' && dt.cmsCount === 0) {
        reviewDaysCount++;
      }
    }
  }

  const cmsOffset = config.cmsCompletedOffset ?? 0;
  cmsCompletedForms = Math.max(0, cmsCompletedForms + cmsOffset);
  cmsScheduledForms = Math.max(0, cmsScheduledForms + cmsOffset);

  const unplacedSAs: SelfAssessment[] = selfAssessments.filter(
    (sa) => !sa.completed && !scheduledSAIds.has(sa.id)
  );
  const saTotalCount = selfAssessments.length;
  const saScheduledCount = saTotalCount - unplacedSAs.length;
  const saDaysRequired = selfAssessments.reduce(
    (sum, sa) => sum + sa.durationDays,
    0
  );
  const cmsTargetForms = config.cmsTargetCount;
  const cmsShortfall = Math.max(0, cmsTargetForms - cmsScheduledForms);

  return {
    totalCalendarDays: allDates.length,
    studyDaysAvailable,
    leaveDaysCount,
    cmsScheduledForms,
    cmsTargetForms,
    cmsCompletedForms,
    cmsDaysCount,
    saScheduledCount,
    saTotalCount,
    saDaysRequired,
    saDaysScheduled,
    ambossDaysCount,
    reviewDaysCount,
    completedDaysCount,
    skippedDaysCount,
    remainingStudyDays,
    unloggedPastDaysCount,
    unplacedSAs,
    cmsShortfall,
  };
}

/**
 * Builds the initial default planner state and auto-spreads the full timeline
 * immediately so first load is populated and balanced.
 */
export function createInitialPlannerState(): PlannerState {
  const baseState: PlannerState = {
    version: PLANNER_SCHEMA_VERSION,
    config: {
      ...DEFAULT_CONFIG,
      leaveDates: [...DEFAULT_CONFIG.leaveDates],
      rules: {
        ...DEFAULT_CONFIG.rules,
        cyclePattern: [...DEFAULT_CONFIG.rules.cyclePattern],
      },
    },
    dayTypes: DEFAULT_DAY_TYPES.map((dt) => ({
      ...dt,
      tasks: dt.tasks.map((t) => ({ ...t })),
    })),
    selfAssessments: DEFAULT_SELF_ASSESSMENTS.map((sa) => ({ ...sa })),
    days: {},
  };

  return autoSpreadSchedule(baseState);
}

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
  PlannerState,
  ScheduleStats,
  SelfAssessment,
} from '../types/planner';
import { addDays, diffDays, enumerateDates } from './dates';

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
        /\b1\s+CMS\s+Form\b/i,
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
 * `cmsRange: [start, end]` to every day whose DayType has `cmsCount > 0`.
 * Handles odd `cmsTargetCount` (e.g. 29 -> final auto-spread CMS day gets [29, 29])
 * and clears stale `cmsRange` from non-CMS days.
 */
export function renumberCMSDays(state: PlannerState): PlannerState {
  const dayTypeMap = buildDayTypeMap(state.dayTypes);
  const allDates = enumerateDates(state.config.startDate, state.config.examDate);
  const target = Math.max(0, state.config.cmsTargetCount);

  let cmsCursor = 1;
  const nextDays: Record<ISODate, DayPlan> = { ...state.days };

  for (const date of allDates) {
    const existing = nextDays[date];
    if (!existing) continue;

    const dt = dayTypeMap.get(existing.dayTypeId);
    if (dt && dt.cmsCount > 0) {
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

/**
 * Auto-spreads SAs, CMS + AMBOSS study rhythm, and overflow review days across
 * `[config.startDate, config.examDate]`, respecting leave days, exam day, and
 * (unless `ignorePins: true`) pinned days.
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

  const nextDays: Record<ISODate, DayPlan> = {};
  const pinnedSAIds = new Set<string>();
  let pinnedCmsForms = 0;

  // Step 1: Place Exam, Leave, and preserved Pinned days; collect open slots.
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

    if (!ignorePins && existing && existing.pinned) {
      nextDays[date] = { ...existing };
      if (existing.saId) {
        pinnedSAIds.add(existing.saId);
      }
      const dt = dayTypeMap.get(existing.dayTypeId);
      if (dt && dt.cmsCount > 0) {
        pinnedCmsForms += existing.cmsRange
          ? existing.cmsRange[1] - existing.cmsRange[0] + 1
          : dt.cmsCount;
      }
      continue;
    }

    openSlots.push(date);
  }

  // Helper to assign a freshly generated day plan on a non-pinned open slot.
  const assignOpenSlot = (
    date: ISODate,
    dayTypeId: string,
    extra?: Partial<Pick<DayPlan, 'saId' | 'saPart'>>
  ) => {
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

  // Step 2: Place Self Assessments not already placed on pinned days.
  const unplacedSAs = selfAssessments.filter((sa) => !pinnedSAIds.has(sa.id));
  const usedSlotIndices = new Set<number>();

  let sasToDistribute = unplacedSAs;
  let runwayLength = openSlots.length;

  // 2a: Optionally anchor the final 1-day SA (e.g. Free 120) ~2 days before exam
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

  // 2b: Distribute remaining SAs across openSlots[0 .. runwayLength - 1].
  const m = sasToDistribute.length;
  if (m > 0 && runwayLength > 0) {
    let prevEndIdx = -1;

    for (let k = 0; k < m; k++) {
      const sa = sasToDistribute[k];
      const minDaysAfter = sasToDistribute
        .slice(k + 1)
        .reduce((sum, item) => sum + item.durationDays, 0);

      const minIdx = prevEndIdx + 1;
      // Maximum start index that still fits this SA
      const hardMaxIdx = runwayLength - sa.durationDays;
      if (minIdx > hardMaxIdx) {
        // Not enough open slots remaining for this SA
        continue;
      }

      // Preferred max start index leaving room for all subsequent SAs
      const softMaxIdx = Math.max(
        minIdx,
        Math.min(hardMaxIdx, runwayLength - minDaysAfter - sa.durationDays)
      );

      // Compute ideal fractional target in [0, runwayLength - 1]
      const baseFraction = (k + 1) / (m + 1);
      const fraction =
        config.rules.saPlacement === 'backloaded'
          ? Math.pow(baseFraction, 0.72)
          : baseFraction;

      const rawTarget = Math.round(fraction * runwayLength) - (sa.durationDays === 2 ? 1 : 0);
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

        // Fallback: consecutive open slots (skipping leave) if no consecutive calendar pair exists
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

  // Step 3: Fill remaining open slots with the study rhythm cycle, then overflow fill.
  const studySlots = openSlots.filter((_, idx) => !usedSlotIndices.has(idx));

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
        : [dayTypes.find((dt) => dt.role !== 'leave' && dt.role !== 'exam')?.id ?? 'open'];

  const overflowTypeId = dayTypeMap.has(config.rules.overflowFill)
    ? config.rules.overflowFill
    : dayTypeMap.has('open')
      ? 'open'
      : effectiveCycle[0];

  let cmsRemaining = Math.max(0, config.cmsTargetCount - pinnedCmsForms);
  let cycleIdx = 0;
  let trailingAmbossAllowed = cmsRemaining > 0;

  for (const date of studySlots) {
    if (cmsRemaining > 0) {
      const typeId = effectiveCycle[cycleIdx % effectiveCycle.length];
      const dt = dayTypeMap.get(typeId);
      assignOpenSlot(date, typeId);
      if (dt && dt.cmsCount > 0) {
        cmsRemaining = Math.max(0, cmsRemaining - dt.cmsCount);
      }
      cycleIdx++;
    } else if (trailingAmbossAllowed) {
      const nextCycleTypeId = effectiveCycle[cycleIdx % effectiveCycle.length];
      const nextDt = dayTypeMap.get(nextCycleTypeId);
      trailingAmbossAllowed = false;
      if (nextDt && nextDt.role === 'amboss') {
        assignOpenSlot(date, nextCycleTypeId);
        cycleIdx++;
      } else {
        assignOpenSlot(date, overflowTypeId);
      }
    } else {
      assignOpenSlot(date, overflowTypeId);
    }
  }

  return renumberCMSDays({
    ...state,
    days: nextDays,
  });
}

/**
 * Computes summary statistics across the configured study timeline.
 */
export function computeScheduleStats(state: PlannerState): ScheduleStats {
  const { config, dayTypes, selfAssessments, days } = state;
  const dayTypeMap = buildDayTypeMap(dayTypes);
  const allDates = enumerateDates(config.startDate, config.examDate);

  let leaveDaysCount = 0;
  let studyDaysAvailable = 0;
  let cmsScheduledForms = 0;
  let cmsCompletedForms = 0;
  let cmsDaysCount = 0;
  let saDaysScheduled = 0;
  let ambossDaysCount = 0;
  let reviewDaysCount = 0;
  let completedDaysCount = 0;

  const scheduledSAIds = new Set<string>();

  for (const date of allDates) {
    const day = days[date];
    const dt = day ? dayTypeMap.get(day.dayTypeId) : undefined;
    const isExam = date === config.examDate || dt?.role === 'exam';
    const isLeave = !isExam && (dt?.role === 'leave' || config.leaveDates.includes(date));

    if (isLeave) {
      leaveDaysCount++;
      continue;
    }

    if (!isExam) {
      studyDaysAvailable++;
    }

    if (!day) continue;

    if (day.completed && !isExam) {
      completedDaysCount++;
    }

    if (day.saId) {
      scheduledSAIds.add(day.saId);
    }

    if (dt) {
      if (dt.cmsCount > 0) {
        cmsDaysCount++;
        const formsOnDay = day.cmsRange
          ? day.cmsRange[1] - day.cmsRange[0] + 1
          : dt.cmsCount;
        cmsScheduledForms += formsOnDay;
        if (day.completed) {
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

  const unplacedSAs: SelfAssessment[] = selfAssessments.filter(
    (sa) => !scheduledSAIds.has(sa.id)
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

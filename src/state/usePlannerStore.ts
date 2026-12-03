import { useCallback, useEffect, useMemo, useState } from 'react';
import { createDefaultDayTasks } from '../data/defaults';
import { diffDays, enumerateDates } from '../engine/dates';
import {
  autoSpreadSchedule,
  computeScheduleStats,
  createInitialPlannerState,
  rebalanceSchedule,
  renumberCMSDays,
} from '../engine/scheduler';
import {
  exportPlannerJSON,
  loadPlannerState,
  parseImportedPlannerJSON,
  savePlannerState,
} from '../engine/storage';
import type {
  AutoSpreadRules,
  DayPlan,
  DayType,
  ISODate,
  PlannerConfig,
  PlannerState,
  RebalanceInput,
  ScheduleStats,
  SelfAssessment,
} from '../types/planner';

const MAX_UNDO_STEPS = 25;
const PROTECTED_DAY_TYPE_IDS = new Set(['leave', 'exam', 'sa-take', 'sa-review']);

function makeId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

function getDayType(state: PlannerState, id: string): DayType | undefined {
  return state.dayTypes.find((dt) => dt.id === id);
}

function createDayPlan(
  date: ISODate,
  dayType: DayType | undefined,
  dayTypeId: string,
  note = ''
): DayPlan {
  return {
    date,
    dayTypeId,
    pinned: dayTypeId === 'exam',
    completed: false,
    tasks: dayType ? createDefaultDayTasks(dayType) : [],
    note,
  };
}

function syncLeaveDatesFromDays(
  days: Record<ISODate, DayPlan>,
  examDate: ISODate
): ISODate[] {
  return Object.values(days)
    .filter((d) => (d.dayTypeId === 'leave' || d.inLeaveBreak === true) && d.date !== examDate)
    .map((d) => d.date)
    .sort();
}

export interface UsePlannerStoreReturn {
  state: PlannerState;
  stats: ScheduleStats;
  canUndo: boolean;
  undo: () => void;

  setDayType: (
    date: ISODate,
    dayTypeId: string,
    options?: { pin?: boolean }
  ) => void;
  updateDay: (date: ISODate, patch: Partial<Omit<DayPlan, 'date'>>) => void;
  toggleDayPin: (date: ISODate) => void;
  toggleDayComplete: (date: ISODate) => void;
  toggleDaySkipped: (date: ISODate) => void;
  toggleDayTask: (date: ISODate, taskId: string) => void;
  addDayTask: (date: ISODate, label: string) => void;
  removeDayTask: (date: ISODate, taskId: string) => void;
  swapDays: (dateA: ISODate, dateB: ISODate) => void;
  assignSAToDay: (
    date: ISODate,
    saId: string | null,
    saPart?: 1 | 2
  ) => void;

  addDayType: (dayType: Omit<DayType, 'id'>) => string;
  updateDayType: (
    id: string,
    patch: Partial<Omit<DayType, 'id'>>
  ) => void;
  deleteDayType: (id: string) => void;

  addSelfAssessment: (sa: Omit<SelfAssessment, 'id'>) => string;
  updateSelfAssessment: (
    id: string,
    patch: Partial<Omit<SelfAssessment, 'id'>>
  ) => void;
  deleteSelfAssessment: (id: string) => void;
  reorderSelfAssessments: (fromIndex: number, toIndex: number) => void;

  updateConfig: (patch: Partial<PlannerConfig>) => void;
  updateRules: (patch: Partial<AutoSpreadRules>) => void;
  toggleLeaveDate: (date: ISODate) => void;

  runAutoSpread: (options?: { ignorePins?: boolean }) => void;
  rebalanceFromDate: (input: RebalanceInput) => void;
  clearScheduleForManual: () => void;
  resetToDefaults: () => void;

  exportStateJson: () => string;
  importStateJson: (
    json: string
  ) => { ok: true } | { ok: false; error: string };
}

interface StoreContainer {
  present: PlannerState;
  history: PlannerState[];
}

export function usePlannerStore(): UsePlannerStoreReturn {
  const [store, setStore] = useState<StoreContainer>(() => ({
    present: loadPlannerState(),
    history: [],
  }));

  const state = store.present;

  // Auto-persist to localStorage on state changes
  useEffect(() => {
    savePlannerState(state);
  }, [state]);

  const stats = useMemo(() => computeScheduleStats(state), [state]);

  const commit = useCallback((updater: (prev: PlannerState) => PlannerState) => {
    setStore((prev) => {
      const next = updater(prev.present);
      if (next === prev.present) return prev;
      const nextHistory = [...prev.history, prev.present].slice(-MAX_UNDO_STEPS);
      return { present: next, history: nextHistory };
    });
  }, []);

  const undo = useCallback(() => {
    setStore((prev) => {
      if (prev.history.length === 0) return prev;
      const previous = prev.history[prev.history.length - 1];
      return {
        present: previous,
        history: prev.history.slice(0, -1),
      };
    });
  }, []);

  const setDayType = useCallback(
    (date: ISODate, dayTypeId: string, options?: { pin?: boolean }) => {
      commit((prev) => {
        if (date === prev.config.examDate && dayTypeId !== 'exam') {
          return prev;
        }
        const existing = prev.days[date];
        const targetType = getDayType(prev, dayTypeId);
        if (!targetType) return prev;

        const nextDay: DayPlan = {
          date,
          dayTypeId,
          pinned:
            dayTypeId === 'leave'
              ? false
              : dayTypeId === 'exam'
                ? true
                : options?.pin ?? existing?.pinned ?? false,
          completed: dayTypeId === 'leave' ? false : existing?.completed ?? false,
          skipped: false,
          tasks: createDefaultDayTasks(targetType),
          note: existing?.note ?? '',
        };

        if (targetType.role === 'sa' && existing?.saId) {
          nextDay.saId = existing.saId;
          nextDay.saPart =
            dayTypeId === 'sa-review' ? 2 : existing.saPart ?? 1;
        }

        if (targetType.cmsCount > 0 && existing?.cmsLabel) {
          nextDay.cmsLabel = existing.cmsLabel;
        }

        const nextDays = {
          ...prev.days,
          [date]: nextDay,
        };

        const nextLeaveDates = syncLeaveDatesFromDays(
          nextDays,
          prev.config.examDate
        );

        return renumberCMSDays({
          ...prev,
          config: {
            ...prev.config,
            leaveDates: nextLeaveDates,
          },
          days: nextDays,
        });
      });
    },
    [commit]
  );

  const updateDay = useCallback(
    (date: ISODate, patch: Partial<Omit<DayPlan, 'date'>>) => {
      commit((prev) => {
        const existing = prev.days[date];
        if (!existing) return prev;
        const nextDays = {
          ...prev.days,
          [date]: {
            ...existing,
            ...patch,
            date,
          },
        };
        return renumberCMSDays({
          ...prev,
          days: nextDays,
        });
      });
    },
    [commit]
  );

  const toggleDayPin = useCallback(
    (date: ISODate) => {
      commit((prev) => {
        const existing = prev.days[date];
        if (!existing || date === prev.config.examDate || existing.dayTypeId === 'leave') {
          return prev;
        }
        return {
          ...prev,
          days: {
            ...prev.days,
            [date]: {
              ...existing,
              pinned: !existing.pinned,
            },
          },
        };
      });
    },
    [commit]
  );

  const toggleDayComplete = useCallback(
    (date: ISODate) => {
      commit((prev) => {
        const existing = prev.days[date];
        if (!existing) return prev;
        const nextCompleted = !existing.completed;
        return {
          ...prev,
          days: {
            ...prev.days,
            [date]: {
              ...existing,
              completed: nextCompleted,
              skipped: nextCompleted ? false : existing.skipped,
            },
          },
        };
      });
    },
    [commit]
  );

  const toggleDaySkipped = useCallback(
    (date: ISODate) => {
      commit((prev) => {
        const existing = prev.days[date];
        if (
          !existing ||
          date === prev.config.examDate ||
          existing.dayTypeId === 'leave'
        ) {
          return prev;
        }
        const nextSkipped = !existing.skipped;
        const nextDay: DayPlan = {
          ...existing,
          skipped: nextSkipped,
        };
        if (nextSkipped) {
          nextDay.completed = false;
          delete nextDay.cmsDone;
          delete nextDay.cmsRange;
          if (nextDay.saId) {
            const sa = prev.selfAssessments.find((s) => s.id === nextDay.saId);
            if (!sa?.completed) {
              delete nextDay.saId;
              delete nextDay.saPart;
            }
          }
        }
        return renumberCMSDays({
          ...prev,
          days: {
            ...prev.days,
            [date]: nextDay,
          },
        });
      });
    },
    [commit]
  );

  const toggleDayTask = useCallback(
    (date: ISODate, taskId: string) => {
      commit((prev) => {
        const existing = prev.days[date];
        if (!existing) return prev;
        const nextTasks = existing.tasks.map((t) =>
          t.id === taskId ? { ...t, done: !t.done } : t
        );
        const allDone =
          nextTasks.length > 0 && nextTasks.every((t) => t.done);
        return {
          ...prev,
          days: {
            ...prev.days,
            [date]: {
              ...existing,
              tasks: nextTasks,
              completed: allDone ? true : existing.completed && allDone,
              skipped: allDone ? false : existing.skipped,
            },
          },
        };
      });
    },
    [commit]
  );

  const addDayTask = useCallback(
    (date: ISODate, label: string) => {
      const trimmed = label.trim();
      if (!trimmed) return;
      commit((prev) => {
        const existing = prev.days[date];
        if (!existing) return prev;
        return {
          ...prev,
          days: {
            ...prev.days,
            [date]: {
              ...existing,
              tasks: [
                ...existing.tasks,
                { id: makeId('task'), label: trimmed, done: false },
              ],
            },
          },
        };
      });
    },
    [commit]
  );

  const removeDayTask = useCallback(
    (date: ISODate, taskId: string) => {
      commit((prev) => {
        const existing = prev.days[date];
        if (!existing) return prev;
        return {
          ...prev,
          days: {
            ...prev.days,
            [date]: {
              ...existing,
              tasks: existing.tasks.filter((t) => t.id !== taskId),
            },
          },
        };
      });
    },
    [commit]
  );

  const swapDays = useCallback(
    (dateA: ISODate, dateB: ISODate) => {
      if (dateA === dateB) return;
      commit((prev) => {
        if (dateA === prev.config.examDate || dateB === prev.config.examDate) {
          return prev;
        }
        const dayA = prev.days[dateA];
        const dayB = prev.days[dateB];
        if (!dayA || !dayB) return prev;

        const nextA: DayPlan = {
          ...dayB,
          date: dateA,
        };
        const nextB: DayPlan = {
          ...dayA,
          date: dateB,
        };

        const nextDays = {
          ...prev.days,
          [dateA]: nextA,
          [dateB]: nextB,
        };

        const nextLeaveDates = syncLeaveDatesFromDays(
          nextDays,
          prev.config.examDate
        );

        return renumberCMSDays({
          ...prev,
          config: {
            ...prev.config,
            leaveDates: nextLeaveDates,
          },
          days: nextDays,
        });
      });
    },
    [commit]
  );

  const assignSAToDay = useCallback(
    (date: ISODate, saId: string | null, saPart?: 1 | 2) => {
      commit((prev) => {
        if (date === prev.config.examDate) return prev;
        const existing = prev.days[date];
        if (!existing) return prev;

        if (!saId) {
          const currentDt = getDayType(prev, existing.dayTypeId);
          const openDt = getDayType(prev, 'open');
          const nextDayTypeId =
            currentDt?.role === 'sa' ? 'open' : existing.dayTypeId;
          const nextDay: DayPlan = {
            ...existing,
            dayTypeId: nextDayTypeId,
            tasks:
              nextDayTypeId !== existing.dayTypeId && openDt
                ? createDefaultDayTasks(openDt)
                : existing.tasks,
          };
          delete nextDay.saId;
          delete nextDay.saPart;

          return renumberCMSDays({
            ...prev,
            days: {
              ...prev.days,
              [date]: nextDay,
            },
          });
        }

        const part: 1 | 2 = saPart ?? 1;
        const targetTypeId = part === 2 ? 'sa-review' : 'sa-take';
        const targetDt = getDayType(prev, targetTypeId);

        const nextDay: DayPlan = {
          ...existing,
          dayTypeId: targetTypeId,
          pinned: true,
          saId,
          saPart: part,
          tasks:
            existing.dayTypeId === targetTypeId
              ? existing.tasks
              : targetDt
                ? createDefaultDayTasks(targetDt)
                : existing.tasks,
        };
        delete nextDay.cmsRange;
        delete nextDay.cmsLabel;

        const nextDays = {
          ...prev.days,
          [date]: nextDay,
        };

        return renumberCMSDays({
          ...prev,
          config: {
            ...prev.config,
            leaveDates: syncLeaveDatesFromDays(nextDays, prev.config.examDate),
          },
          days: nextDays,
        });
      });
    },
    [commit]
  );

  const addDayType = useCallback(
    (dayType: Omit<DayType, 'id'>): string => {
      const id = makeId('dt');
      commit((prev) => ({
        ...prev,
        dayTypes: [
          ...prev.dayTypes,
          {
            ...dayType,
            id,
            builtIn: false,
            tasks: dayType.tasks.map((t) => ({
              id: t.id || makeId('tpl'),
              label: t.label,
            })),
          },
        ],
      }));
      return id;
    },
    [commit]
  );

  const updateDayType = useCallback(
    (id: string, patch: Partial<Omit<DayType, 'id'>>) => {
      commit((prev) => {
        const idx = prev.dayTypes.findIndex((dt) => dt.id === id);
        if (idx === -1) return prev;
        const oldDt = prev.dayTypes[idx];
        const nextDt: DayType = { ...oldDt, ...patch, id };
        const nextDayTypes = prev.dayTypes.map((dt) =>
          dt.id === id ? nextDt : dt
        );

        let nextDays = prev.days;
        if (patch.tasks !== undefined) {
          const oldTemplateIds = new Set(oldDt.tasks.map((t) => t.id));
          nextDays = { ...prev.days };
          for (const [date, day] of Object.entries(nextDays)) {
            if (day.dayTypeId === id && !day.completed) {
              const existingById = new Map(day.tasks.map((t) => [t.id, t]));
              const syncedTemplateTasks = nextDt.tasks.map((tpl) => ({
                id: tpl.id,
                label: tpl.label,
                done: existingById.get(tpl.id)?.done ?? false,
              }));
              const customDayTasks = day.tasks.filter(
                (t) => !oldTemplateIds.has(t.id)
              );
              nextDays[date] = {
                ...day,
                tasks: [...syncedTemplateTasks, ...customDayTasks],
              };
            }
          }
        }

        return renumberCMSDays({
          ...prev,
          dayTypes: nextDayTypes,
          days: nextDays,
        });
      });
    },
    [commit]
  );

  const deleteDayType = useCallback(
    (id: string) => {
      if (PROTECTED_DAY_TYPE_IDS.has(id)) return;
      commit((prev) => {
        const exists = prev.dayTypes.some((dt) => dt.id === id);
        if (!exists) return prev;

        const openDt = getDayType(prev, 'open');
        const leaveDt = getDayType(prev, 'leave');
        const nextDayTypes = prev.dayTypes.filter((dt) => dt.id !== id);
        const nextCycle = prev.config.rules.cyclePattern.filter(
          (cid) => cid !== id
        );

        const nextDays: Record<ISODate, DayPlan> = { ...prev.days };
        for (const [date, day] of Object.entries(nextDays)) {
          if (day.dayTypeId === id) {
            if (day.inLeaveBreak) {
              nextDays[date] = createDayPlan(date, leaveDt, 'leave', day.note);
            } else {
              nextDays[date] = {
                ...day,
                dayTypeId: 'open',
                tasks: openDt ? createDefaultDayTasks(openDt) : [],
              };
            }
          }
        }

        const nextRules: AutoSpreadRules = {
          ...prev.config.rules,
          cyclePattern: nextCycle,
          preSaDayTypeId:
            prev.config.rules.preSaDayTypeId === id
              ? null
              : prev.config.rules.preSaDayTypeId,
          postSaDayTypeId:
            prev.config.rules.postSaDayTypeId === id
              ? null
              : prev.config.rules.postSaDayTypeId,
          leaveBridgeDayTypeId:
            prev.config.rules.leaveBridgeDayTypeId === id
              ? null
              : prev.config.rules.leaveBridgeDayTypeId,
        };

        return renumberCMSDays({
          ...prev,
          config: {
            ...prev.config,
            rules: nextRules,
          },
          dayTypes: nextDayTypes,
          days: nextDays,
        });
      });
    },
    [commit]
  );

  const addSelfAssessment = useCallback(
    (sa: Omit<SelfAssessment, 'id'>): string => {
      const id = makeId('sa');
      commit((prev) => ({
        ...prev,
        selfAssessments: [...prev.selfAssessments, { ...sa, id }],
      }));
      return id;
    },
    [commit]
  );

  const updateSelfAssessment = useCallback(
    (id: string, patch: Partial<Omit<SelfAssessment, 'id'>>) => {
      commit((prev) => ({
        ...prev,
        selfAssessments: prev.selfAssessments.map((sa) =>
          sa.id === id ? { ...sa, ...patch, id } : sa
        ),
      }));
    },
    [commit]
  );

  const deleteSelfAssessment = useCallback(
    (id: string) => {
      commit((prev) => {
        const openDt = getDayType(prev, 'open');
        const nextDays: Record<ISODate, DayPlan> = { ...prev.days };
        for (const [date, day] of Object.entries(nextDays)) {
          if (day.saId === id) {
            const cleared: DayPlan = {
              ...day,
              dayTypeId: 'open',
              pinned: false,
              tasks: openDt ? createDefaultDayTasks(openDt) : [],
            };
            delete cleared.saId;
            delete cleared.saPart;
            nextDays[date] = cleared;
          }
        }

        return renumberCMSDays({
          ...prev,
          selfAssessments: prev.selfAssessments.filter((sa) => sa.id !== id),
          days: nextDays,
        });
      });
    },
    [commit]
  );

  const reorderSelfAssessments = useCallback(
    (fromIndex: number, toIndex: number) => {
      commit((prev) => {
        const list = [...prev.selfAssessments];
        if (
          fromIndex < 0 ||
          fromIndex >= list.length ||
          toIndex < 0 ||
          toIndex >= list.length ||
          fromIndex === toIndex
        ) {
          return prev;
        }
        const [moved] = list.splice(fromIndex, 1);
        list.splice(toIndex, 0, moved);
        return {
          ...prev,
          selfAssessments: list,
        };
      });
    },
    [commit]
  );

  const updateConfig = useCallback(
    (patch: Partial<PlannerConfig>) => {
      commit((prev) => {
        const nextStart = patch.startDate ?? prev.config.startDate;
        const nextExam = patch.examDate ?? prev.config.examDate;
        if (diffDays(nextStart, nextExam) < 0) {
          return prev;
        }

        const datesChanged =
          nextStart !== prev.config.startDate ||
          nextExam !== prev.config.examDate;

        const nextLeaveInput = patch.leaveDates ?? prev.config.leaveDates;
        const nextLeaveSet = new Set(
          nextLeaveInput.filter((d) => d !== nextExam)
        );

        const openDt = getDayType(prev, 'open');
        const leaveDt = getDayType(prev, 'leave');
        const examDt = getDayType(prev, 'exam');

        let nextDays: Record<ISODate, DayPlan> = { ...prev.days };

        if (datesChanged || patch.leaveDates !== undefined) {
          const allDates = enumerateDates(nextStart, nextExam);
          const rebuilt: Record<ISODate, DayPlan> = {};

          for (const d of allDates) {
            const existing = prev.days[d];
            if (d === nextExam) {
              rebuilt[d] =
                existing && existing.dayTypeId === 'exam'
                  ? { ...existing, pinned: true }
                  : createDayPlan(d, examDt, 'exam', existing?.note ?? '');
            } else if (nextLeaveSet.has(d)) {
              rebuilt[d] =
                existing && (existing.dayTypeId === 'leave' || existing.inLeaveBreak)
                  ? existing
                  : createDayPlan(d, leaveDt, 'leave', existing?.note ?? '');
            } else if (
              existing &&
              existing.dayTypeId !== 'exam' &&
              existing.dayTypeId !== 'leave' &&
              !existing.inLeaveBreak
            ) {
              rebuilt[d] = existing;
            } else {
              rebuilt[d] = createDayPlan(d, openDt, 'open', existing?.note ?? '');
            }
          }
          nextDays = rebuilt;
        }

        const syncedLeaveDates = syncLeaveDatesFromDays(nextDays, nextExam);

        return renumberCMSDays({
          ...prev,
          config: {
            ...prev.config,
            ...patch,
            startDate: nextStart,
            examDate: nextExam,
            leaveDates: syncedLeaveDates,
            rules: patch.rules
              ? { ...prev.config.rules, ...patch.rules }
              : prev.config.rules,
          },
          days: nextDays,
        });
      });
    },
    [commit]
  );

  const updateRules = useCallback(
    (patch: Partial<AutoSpreadRules>) => {
      commit((prev) => ({
        ...prev,
        config: {
          ...prev.config,
          rules: {
            ...prev.config.rules,
            ...patch,
          },
        },
      }));
    },
    [commit]
  );

  const toggleLeaveDate = useCallback(
    (date: ISODate) => {
      commit((prev) => {
        if (date === prev.config.examDate) return prev;
        const existing = prev.days[date];
        if (!existing) return prev;

        const isCurrentlyLeave =
          existing.dayTypeId === 'leave' ||
          prev.config.leaveDates.includes(date);

        const nextTypeId = isCurrentlyLeave ? 'open' : 'leave';
        const nextDt = getDayType(prev, nextTypeId);

        const nextDays: Record<ISODate, DayPlan> = {
          ...prev.days,
          [date]: createDayPlan(date, nextDt, nextTypeId, existing.note),
        };

        return renumberCMSDays({
          ...prev,
          config: {
            ...prev.config,
            leaveDates: syncLeaveDatesFromDays(nextDays, prev.config.examDate),
          },
          days: nextDays,
        });
      });
    },
    [commit]
  );

  const runAutoSpread = useCallback(
    (options?: { ignorePins?: boolean }) => {
      commit((prev) => autoSpreadSchedule(prev, options));
    },
    [commit]
  );

  const rebalanceFromDate = useCallback(
    (input: RebalanceInput) => {
      commit((prev) => rebalanceSchedule(prev, input));
    },
    [commit]
  );

  const clearScheduleForManual = useCallback(() => {
    commit((prev) => {
      const openDt = getDayType(prev, 'open');
      const nextDays: Record<ISODate, DayPlan> = {};

      for (const [date, day] of Object.entries(prev.days)) {
        if (date === prev.config.examDate || day.dayTypeId === 'leave') {
          nextDays[date] = day;
        } else {
          nextDays[date] = createDayPlan(date, openDt, 'open', day.note);
        }
      }

      return renumberCMSDays({
        ...prev,
        days: nextDays,
      });
    });
  }, [commit]);

  const resetToDefaults = useCallback(() => {
    commit(() => createInitialPlannerState());
  }, [commit]);

  const exportStateJson = useCallback(() => {
    return exportPlannerJSON(state);
  }, [state]);

  const importStateJson = useCallback(
    (json: string): { ok: true } | { ok: false; error: string } => {
      const result = parseImportedPlannerJSON(json);
      if (!result.ok) {
        return { ok: false, error: result.error };
      }
      commit(() => renumberCMSDays(result.state));
      return { ok: true };
    },
    [commit]
  );

  return {
    state,
    stats,
    canUndo: store.history.length > 0,
    undo,
    setDayType,
    updateDay,
    toggleDayPin,
    toggleDayComplete,
    toggleDaySkipped,
    toggleDayTask,
    addDayTask,
    removeDayTask,
    swapDays,
    assignSAToDay,
    addDayType,
    updateDayType,
    deleteDayType,
    addSelfAssessment,
    updateSelfAssessment,
    deleteSelfAssessment,
    reorderSelfAssessments,
    updateConfig,
    updateRules,
    toggleLeaveDate,
    runAutoSpread,
    rebalanceFromDate,
    clearScheduleForManual,
    resetToDefaults,
    exportStateJson,
    importStateJson,
  };
}

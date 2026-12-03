import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowLeftRight,
  Check,
  ChevronDown,
  ChevronUp,
  Minus,
  Plus,
  RefreshCw,
  X,
} from 'lucide-react';
import type {
  DayPlan,
  DayType,
  ISODate,
  PastDayRecapUpdate,
  PastDayStatus,
  PlannerState,
  RebalanceInput,
  SelfAssessment,
} from '../types/planner';
import {
  addDays,
  enumerateDates,
  formatShortDate,
  getTodayISO,
} from '../engine/dates';
import { previewRebalance } from '../engine/scheduler';

export interface RebalanceModalProps {
  isOpen: boolean;
  state: PlannerState;
  onClose: () => void;
  onApply: (input: RebalanceInput) => void;
}

const MAX_CMS_TARGET = 99;
const RECENT_PAST_DAYS_LIMIT = 8;

function clampISODate(date: ISODate, minDate: ISODate, maxDate: ISODate): ISODate {
  if (maxDate < minDate) return minDate;
  if (date < minDate) return minDate;
  if (date > maxDate) return maxDate;
  return date;
}

function getPastStudyDays(
  state: PlannerState,
  fromDate: ISODate,
  dayTypeMap: Map<string, DayType>
): DayPlan[] {
  const { startDate, examDate, leaveDates } = state.config;
  if (fromDate <= startDate) return [];
  const lastPastDate = addDays(fromDate, -1);
  if (lastPastDate < startDate) return [];

  const leaveSet = new Set<ISODate>(leaveDates);
  const dates = enumerateDates(startDate, lastPastDate);
  const result: DayPlan[] = [];

  for (const date of dates) {
    if (date >= examDate) continue;
    const day = state.days[date];
    if (!day) {
      if (leaveSet.has(date)) continue;
      continue;
    }
    const dt = dayTypeMap.get(day.dayTypeId);
    if (dt?.role === 'leave' || dt?.role === 'exam') continue;
    result.push(day);
  }

  return result;
}

function getPastDayCmsContribution(
  dt: DayType | undefined,
  update: PastDayRecapUpdate | undefined
): number {
  if (!dt || dt.cmsCount <= 0) return 0;
  const status: PastDayStatus = update?.status ?? 'done';
  if (status === 'skipped') return 0;
  if (status === 'partial') {
    return update?.cmsDone ?? Math.min(1, dt.cmsCount);
  }
  return dt.cmsCount;
}

function buildInitialPastUpdates(
  pastDays: DayPlan[],
  completedSASet: Set<string>
): Record<ISODate, PastDayRecapUpdate> {
  const updates: Record<ISODate, PastDayRecapUpdate> = {};

  for (const day of pastDays) {
    if (day.completed && day.cmsDone !== undefined) {
      updates[day.date] = { status: 'partial', cmsDone: day.cmsDone };
    } else if (day.completed) {
      updates[day.date] = { status: 'done' };
    } else if (day.skipped) {
      updates[day.date] = { status: 'skipped' };
    } else if (day.saId) {
      updates[day.date] = {
        status: completedSASet.has(day.saId) ? 'done' : 'skipped',
      };
    } else {
      updates[day.date] = { status: 'done' };
    }
  }

  return updates;
}

function getPastDayContext(
  day: DayPlan,
  dt: DayType | undefined,
  saMap: Map<string, SelfAssessment>
): string {
  if (day.saId) {
    const sa = saMap.get(day.saId);
    if (sa) {
      return sa.durationDays === 2 && day.saPart
        ? `${sa.name} D${day.saPart}`
        : sa.name;
    }
  }
  if (day.cmsRange) {
    return day.cmsRange[0] === day.cmsRange[1]
      ? `CMS #${day.cmsRange[0]}`
      : `CMS #${day.cmsRange[0]}–${day.cmsRange[1]}`;
  }
  if (dt) {
    if (dt.cmsCount > 0) return `${dt.cmsCount} CMS`;
    return dt.shortName;
  }
  return 'Study';
}

export const RebalanceModal: React.FC<RebalanceModalProps> = ({
  isOpen,
  state,
  onClose,
  onApply,
}) => {
  const minDate = state.config.startDate;
  const rawMaxDate = addDays(state.config.examDate, -1);
  const maxDate = rawMaxDate < minDate ? minDate : rawMaxDate;
  const clampedToday = clampISODate(getTodayISO(), minDate, maxDate);
  const tomorrowISO = addDays(clampedToday, 1);
  const hasTomorrow = tomorrowISO < state.config.examDate && tomorrowISO <= maxDate;

  const dayTypeMap = useMemo(
    () => new Map<string, DayType>(state.dayTypes.map((dt) => [dt.id, dt])),
    [state.dayTypes]
  );

  const saMap = useMemo(
    () => new Map<string, SelfAssessment>(state.selfAssessments.map((sa) => [sa.id, sa])),
    [state.selfAssessments]
  );

  const [fromDate, setFromDate] = useState<ISODate>(clampedToday);
  const [pastDayUpdates, setPastDayUpdates] = useState<Record<ISODate, PastDayRecapUpdate>>({});
  const [completedSAIds, setCompletedSAIds] = useState<string[]>([]);
  const [cmsDoneTotal, setCmsDoneTotal] = useState<number>(0);
  const [effectiveTarget, setEffectiveTarget] = useState<number>(state.config.cmsTargetCount);
  const [keepPinnedFuture, setKeepPinnedFuture] = useState<boolean>(true);
  const [showAllPastDays, setShowAllPastDays] = useState<boolean>(false);

  const initializeForDate = (targetFromDate: ISODate, activeCompletedSAIds: string[]) => {
    const completedSet = new Set(activeCompletedSAIds);
    const past = getPastStudyDays(state, targetFromDate, dayTypeMap);
    const initialUpdates = buildInitialPastUpdates(past, completedSet);
    const pastCmsSum = past.reduce((sum, d) => {
      const dt = dayTypeMap.get(d.dayTypeId);
      return sum + getPastDayCmsContribution(dt, initialUpdates[d.date]);
    }, 0);
    const offset = state.config.cmsCompletedOffset ?? 0;

    setFromDate(targetFromDate);
    setPastDayUpdates(initialUpdates);
    setCmsDoneTotal(Math.max(0, pastCmsSum + offset));
    setShowAllPastDays(false);
  };

  // Re-initialize state whenever the modal opens
  useEffect(() => {
    if (!isOpen) return;
    const initialCompletedSAs = state.selfAssessments
      .filter((sa) => sa.completed)
      .map((sa) => sa.id);
    setCompletedSAIds(initialCompletedSAs);
    setEffectiveTarget(state.config.cmsTargetCount);
    setKeepPinnedFuture(true);
    initializeForDate(clampedToday, initialCompletedSAs);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  // Close cleanly on Escape
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  const pastDays = useMemo(
    () => (isOpen ? getPastStudyDays(state, fromDate, dayTypeMap) : []),
    [isOpen, state, fromDate, dayTypeMap]
  );

  const currentInput: RebalanceInput = useMemo(
    () => ({
      fromDate,
      pastDayUpdates,
      completedSAIds,
      cmsDoneTotal,
      cmsTargetCount:
        effectiveTarget !== state.config.cmsTargetCount ? effectiveTarget : undefined,
      keepPinnedFuture,
    }),
    [
      fromDate,
      pastDayUpdates,
      completedSAIds,
      cmsDoneTotal,
      effectiveTarget,
      state.config.cmsTargetCount,
      keepPinnedFuture,
    ]
  );

  const preview = useMemo(
    () => (isOpen ? previewRebalance(state, currentInput) : null),
    [isOpen, state, currentInput]
  );

  if (!isOpen || !preview) return null;

  const cmsLeft = Math.max(0, effectiveTarget - cmsDoneTotal);
  const completedSASet = new Set(completedSAIds);

  const handleSelectAnchorDate = (nextDate: ISODate) => {
    if (!nextDate) return;
    const clamped = clampISODate(nextDate, minDate, maxDate);
    if (clamped === fromDate) return;
    initializeForDate(clamped, completedSAIds);
  };

  const handleCyclePastDay = (day: DayPlan) => {
    const dt = dayTypeMap.get(day.dayTypeId);
    const current = pastDayUpdates[day.date] ?? { status: 'done' as PastDayStatus };
    const canPartial = Boolean(dt && dt.cmsCount >= 2);

    let next: PastDayRecapUpdate;
    if (canPartial) {
      if (current.status === 'done') {
        next = { status: 'partial', cmsDone: 1 };
      } else if (current.status === 'partial') {
        next = { status: 'skipped' };
      } else {
        next = { status: 'done' };
      }
    } else {
      next = current.status === 'done' ? { status: 'skipped' } : { status: 'done' };
    }

    const oldCms = getPastDayCmsContribution(dt, current);
    const newCms = getPastDayCmsContribution(dt, next);
    const delta = newCms - oldCms;

    const nextUpdates: Record<ISODate, PastDayRecapUpdate> = {
      ...pastDayUpdates,
      [day.date]: next,
    };
    setPastDayUpdates(nextUpdates);

    if (delta !== 0) {
      setCmsDoneTotal((prev) => Math.max(0, prev + delta));
    }

    // Keep SA completion state in sync when toggling a past SA day
    if (day.saId) {
      const sa = saMap.get(day.saId);
      if (sa) {
        if (sa.durationDays === 1) {
          setCompletedSAIds((prev) => {
            if (next.status === 'done') {
              return prev.includes(sa.id) ? prev : [...prev, sa.id];
            }
            return prev.filter((id) => id !== sa.id);
          });
        } else {
          // 2-day SA: mark complete if both Day 1 & Day 2 are in pastDays and both are done;
          // unmark if either is skipped (preserving mid-SA Day 1 carry-over when Day 2 is future).
          const saPastDays = pastDays.filter((d) => d.saId === sa.id);
          const hasDay1 = saPastDays.some((d) => d.saPart === 1);
          const hasDay2 = saPastDays.some((d) => d.saPart === 2);
          if (next.status === 'skipped') {
            setCompletedSAIds((prev) => prev.filter((id) => id !== sa.id));
          } else if (
            hasDay1 &&
            hasDay2 &&
            saPastDays.every((d) => (nextUpdates[d.date]?.status ?? 'done') === 'done')
          ) {
            setCompletedSAIds((prev) => (prev.includes(sa.id) ? prev : [...prev, sa.id]));
          }
        }
      }
    }
  };

  const handleBulkSetPastDays = (targetStatus: 'done' | 'skipped') => {
    let oldCmsSum = 0;
    let newCmsSum = 0;
    const nextUpdates: Record<ISODate, PastDayRecapUpdate> = { ...pastDayUpdates };

    for (const day of pastDays) {
      if (day.saId) continue; // SA completion is controlled independently
      const dt = dayTypeMap.get(day.dayTypeId);
      const prevUpdate = pastDayUpdates[day.date] ?? { status: 'done' as PastDayStatus };
      const nextUpdate: PastDayRecapUpdate = { status: targetStatus };
      oldCmsSum += getPastDayCmsContribution(dt, prevUpdate);
      newCmsSum += getPastDayCmsContribution(dt, nextUpdate);
      nextUpdates[day.date] = nextUpdate;
    }

    setPastDayUpdates(nextUpdates);
    const delta = newCmsSum - oldCmsSum;
    if (delta !== 0) {
      setCmsDoneTotal((prev) => Math.max(0, prev + delta));
    }
  };

  const handleAdjustDone = (delta: number) => {
    setCmsDoneTotal((prev) => Math.max(0, Math.min(effectiveTarget, prev + delta)));
  };

  const handleAdjustLeft = (delta: number) => {
    const nextLeft = Math.max(0, cmsLeft + delta);
    if (nextLeft > effectiveTarget) {
      const cappedTarget = Math.min(MAX_CMS_TARGET, nextLeft);
      setEffectiveTarget(cappedTarget);
      setCmsDoneTotal(0);
    } else {
      setCmsDoneTotal(Math.max(0, effectiveTarget - nextLeft));
    }
  };

  const handleToggleSA = (sa: SelfAssessment) => {
    const willBeDone = !completedSASet.has(sa.id);
    setCompletedSAIds((prev) =>
      willBeDone ? [...prev, sa.id] : prev.filter((id) => id !== sa.id)
    );

    // Sync any past day pills referencing this SA
    const matchingPastDays = pastDays.filter((d) => d.saId === sa.id);
    if (matchingPastDays.length > 0) {
      setPastDayUpdates((prev) => {
        const next = { ...prev };
        for (const d of matchingPastDays) {
          next[d.date] = { status: willBeDone ? 'done' : 'skipped' };
        }
        return next;
      });
    }
  };

  const handleApply = () => {
    onApply(currentInput);
    onClose();
  };

  const visiblePastDays =
    showAllPastDays || pastDays.length <= RECENT_PAST_DAYS_LIMIT
      ? pastDays
      : pastDays.slice(-RECENT_PAST_DAYS_LIMIT);

  const isTight =
    preview.shortfallDays > 0 ||
    preview.cmsShortfall > 0 ||
    preview.unplacedSAsCount > 0;

  const tightSummary = (() => {
    const parts: string[] = [];
    if (preview.cmsShortfall > 0) {
      parts.push(`${preview.cmsShortfall} CMS`);
    }
    if (preview.unplacedSAsCount > 0) {
      parts.push(
        `${preview.unplacedSAsCount} ${preview.unplacedSAsCount === 1 ? 'SA' : 'SAs'}`
      );
    }
    if (parts.length > 0) {
      return `${parts.join(' & ')} tight for ${preview.remainingStudyDays} remaining study days — consider adjusting cycle or leave days.`;
    }
    return `${preview.shortfallDays}d tight for ${preview.remainingStudyDays} remaining study days — consider adjusting cycle or leave days.`;
  })();

  const isTodaySelected = fromDate === clampedToday;
  const isTomorrowSelected = hasTomorrow && fromDate === tomorrowISO;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="rebalance-modal-title"
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/25 dark:bg-black/55 backdrop-blur-[2px]"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-xl max-h-[90vh] flex flex-col rounded-2xl bg-[#FAF9F6] dark:bg-[#181A1E] border border-[#E6E5E0] dark:border-[#2A2D34] shadow-2xl overflow-hidden"
      >
        {/* Header */}
        <div className="px-5 py-4 bg-white dark:bg-[#181A1E] border-b border-[#E6E5E0] dark:border-[#2A2D34] flex items-start justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <RefreshCw className="w-4 h-4 text-[#5C5A52] dark:text-[#A3A199] shrink-0" />
              <h2
                id="rebalance-modal-title"
                className="text-[15px] font-semibold tracking-tight text-[#1C1B18] dark:text-[#F3F2EE]"
              >
                Catch Up &amp; Rebalance
              </h2>
            </div>
            <p className="mt-1 text-xs text-[#6B6860] dark:text-[#98968E] leading-relaxed">
              Tell TigerX what&apos;s done or left — remaining work spreads cleanly from your anchor date forward.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close rebalance modal"
            className="p-1.5 -mr-1 -mt-1 rounded-lg text-[#6B6860] dark:text-[#98968E] hover:text-[#1C1B18] dark:hover:text-[#F3F2EE] hover:bg-[#EFECE6] dark:hover:bg-[#252830] transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-5">
          {/* Section 1: Anchor Date */}
          <section aria-label="Rebalance starting from">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] font-medium uppercase tracking-wider text-[#6B6860] dark:text-[#98968E]">
                Rebalance starting from
              </span>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => handleSelectAnchorDate(clampedToday)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                    isTodaySelected
                      ? 'bg-[#1C1B18] dark:bg-[#F3F2EE] text-[#FAF9F6] dark:text-[#111214] border-transparent'
                      : 'bg-white dark:bg-[#111214] border-[#E6E5E0] dark:border-[#2A2D34] text-[#5C5A52] dark:text-[#A3A199] hover:border-[#C9C7BE] dark:hover:border-[#3D414C]'
                  }`}
                >
                  Today
                </button>
                {hasTomorrow && (
                  <button
                    type="button"
                    onClick={() => handleSelectAnchorDate(tomorrowISO)}
                    className={`px-2.5 py-1 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                      isTomorrowSelected
                        ? 'bg-[#1C1B18] dark:bg-[#F3F2EE] text-[#FAF9F6] dark:text-[#111214] border-transparent'
                        : 'bg-white dark:bg-[#111214] border-[#E6E5E0] dark:border-[#2A2D34] text-[#5C5A52] dark:text-[#A3A199] hover:border-[#C9C7BE] dark:hover:border-[#3D414C]'
                    }`}
                  >
                    Tomorrow
                  </button>
                )}
                <input
                  type="date"
                  aria-label="Anchor date"
                  min={minDate}
                  max={maxDate}
                  value={fromDate}
                  onChange={(e) => handleSelectAnchorDate(e.target.value)}
                  className="px-2.5 py-1 rounded-lg text-xs font-medium tabular-nums bg-white dark:bg-[#111214] border border-[#E6E5E0] dark:border-[#2A2D34] text-[#1C1B18] dark:text-[#F3F2EE] focus:outline-none focus:ring-2 focus:ring-[#1C1B18]/15 dark:focus:ring-[#F3F2EE]/20 cursor-pointer"
                />
              </div>
            </div>
          </section>

          {/* Section 2: Previous Days Recap */}
          <section aria-label="Previous days recap">
            {pastDays.length === 0 ? (
              <div className="px-3.5 py-2.5 rounded-xl bg-white/80 dark:bg-[#111214]/60 border border-[#E6E5E0] dark:border-[#2A2D34] text-xs text-[#6B6860] dark:text-[#98968E]">
                Starting from <span className="font-medium text-[#1C1B18] dark:text-[#F3F2EE]">{formatShortDate(fromDate)}</span> — adjust remaining totals below, or switch to Tomorrow to log today.
              </div>
            ) : (
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-medium uppercase tracking-wider text-[#6B6860] dark:text-[#98968E]">
                    Previous study days ({pastDays.length})
                  </span>
                  <div className="flex items-center gap-1.5 text-[11px]">
                    <button
                      type="button"
                      onClick={() => handleBulkSetPastDays('done')}
                      className="px-2 py-0.5 rounded-md text-[#5C5A52] dark:text-[#A3A199] hover:text-[#1C1B18] dark:hover:text-[#F3F2EE] hover:bg-[#EFECE6] dark:hover:bg-[#252830] transition-colors cursor-pointer"
                    >
                      All done
                    </button>
                    <span className="text-[#C9C7BE] dark:text-[#3D414C]">·</span>
                    <button
                      type="button"
                      onClick={() => handleBulkSetPastDays('skipped')}
                      className="px-2 py-0.5 rounded-md text-[#5C5A52] dark:text-[#A3A199] hover:text-[#1C1B18] dark:hover:text-[#F3F2EE] hover:bg-[#EFECE6] dark:hover:bg-[#252830] transition-colors cursor-pointer"
                    >
                      All skipped
                    </button>
                  </div>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {visiblePastDays.map((day) => {
                    const dt = dayTypeMap.get(day.dayTypeId);
                    const update = pastDayUpdates[day.date] ?? { status: 'done' as PastDayStatus };
                    const context = getPastDayContext(day, dt, saMap);
                    const totalForDay = dt?.cmsCount ?? 2;

                    const pillStyle =
                      update.status === 'done'
                        ? 'bg-emerald-50/75 dark:bg-emerald-950/30 border-emerald-200/80 dark:border-emerald-800/50 text-[#1C1B18] dark:text-[#F3F2EE]'
                        : update.status === 'partial'
                          ? 'bg-amber-50/80 dark:bg-amber-950/30 border-amber-200/80 dark:border-amber-800/50 text-[#1C1B18] dark:text-[#F3F2EE]'
                          : 'bg-[#F2F1EC] dark:bg-[#14161A] border-[#E6E5E0] dark:border-[#2A2D34] text-[#7D7A72] dark:text-[#7E7C75] opacity-75';

                    return (
                      <button
                        key={day.date}
                        type="button"
                        onClick={() => handleCyclePastDay(day)}
                        title="Click to cycle status"
                        className={`inline-flex items-center gap-2 px-2.5 py-1.5 rounded-xl border text-left transition-colors cursor-pointer hover:brightness-[0.98] dark:hover:brightness-110 ${pillStyle}`}
                      >
                        <div className="flex flex-col leading-tight">
                          <span className="text-[11px] font-semibold tabular-nums">
                            {formatShortDate(day.date)}
                          </span>
                          <span className="text-[10px] text-[#6B6860] dark:text-[#98968E] truncate max-w-[100px]">
                            {context}
                          </span>
                        </div>
                        {update.status === 'done' && (
                          <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md text-[10px] font-medium bg-emerald-100/90 dark:bg-emerald-900/50 text-emerald-800 dark:text-emerald-200">
                            <Check className="w-2.5 h-2.5" />
                            Done
                          </span>
                        )}
                        {update.status === 'partial' && (
                          <span className="inline-flex items-center px-1.5 py-0.5 rounded-md text-[10px] font-medium tabular-nums bg-amber-100/90 dark:bg-amber-900/50 text-amber-800 dark:text-amber-200">
                            {update.cmsDone ?? 1}/{totalForDay} CMS
                          </span>
                        )}
                        {update.status === 'skipped' && (
                          <span className="inline-flex items-center px-1.5 py-0.5 rounded-md text-[10px] font-medium bg-[#E6E5E0]/80 dark:bg-[#252830] text-[#6B6860] dark:text-[#98968E]">
                            Skipped
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>

                {pastDays.length > RECENT_PAST_DAYS_LIMIT && (
                  <button
                    type="button"
                    onClick={() => setShowAllPastDays((prev) => !prev)}
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-[#6B6860] dark:text-[#98968E] hover:text-[#1C1B18] dark:hover:text-[#F3F2EE] transition-colors cursor-pointer"
                  >
                    {showAllPastDays ? (
                      <>
                        <ChevronUp className="w-3.5 h-3.5" />
                        Show recent {RECENT_PAST_DAYS_LIMIT}
                      </>
                    ) : (
                      <>
                        <ChevronDown className="w-3.5 h-3.5" />
                        Show all {pastDays.length}
                      </>
                    )}
                  </button>
                )}
              </div>
            )}
          </section>

          {/* Section 3: What's Done / What's Left */}
          <section aria-label="Remaining work" className="space-y-4">
            {/* CMS Forms Paired Stepper Card */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-medium uppercase tracking-wider text-[#6B6860] dark:text-[#98968E]">
                  CMS Forms
                </span>
                <span className="text-[11px] tabular-nums text-[#6B6860] dark:text-[#98968E]">
                  Target: {effectiveTarget} total CMS forms
                </span>
              </div>

              <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 p-3 rounded-xl bg-white dark:bg-[#111214] border border-[#E6E5E0] dark:border-[#2A2D34]">
                {/* Done so far */}
                <div className="flex flex-col items-center gap-1.5">
                  <span className="text-[11px] font-medium text-[#6B6860] dark:text-[#98968E]">
                    Done so far
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      aria-label="Decrease CMS done"
                      disabled={cmsDoneTotal <= 0}
                      onClick={() => handleAdjustDone(-1)}
                      className="w-7 h-7 rounded-lg flex items-center justify-center border border-[#E6E5E0] dark:border-[#2A2D34] text-[#1C1B18] dark:text-[#F3F2EE] hover:bg-[#EFECE6] dark:hover:bg-[#252830] disabled:opacity-35 disabled:cursor-not-allowed transition-colors cursor-pointer"
                    >
                      <Minus className="w-3.5 h-3.5" />
                    </button>
                    <span
                      data-testid="cms-done-count"
                      className="w-8 text-center text-base font-semibold tabular-nums text-[#1C1B18] dark:text-[#F3F2EE]"
                    >
                      {cmsDoneTotal}
                    </span>
                    <button
                      type="button"
                      aria-label="Increase CMS done"
                      disabled={cmsDoneTotal >= effectiveTarget}
                      onClick={() => handleAdjustDone(1)}
                      className="w-7 h-7 rounded-lg flex items-center justify-center border border-[#E6E5E0] dark:border-[#2A2D34] text-[#1C1B18] dark:text-[#F3F2EE] hover:bg-[#EFECE6] dark:hover:bg-[#252830] disabled:opacity-35 disabled:cursor-not-allowed transition-colors cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <ArrowLeftRight className="w-4 h-4 text-[#B5B2A8] dark:text-[#4B4F5B]" />

                {/* Left to spread */}
                <div className="flex flex-col items-center gap-1.5">
                  <span className="text-[11px] font-medium text-[#6B6860] dark:text-[#98968E]">
                    Left to spread
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      aria-label="Decrease CMS left"
                      disabled={cmsLeft <= 0}
                      onClick={() => handleAdjustLeft(-1)}
                      className="w-7 h-7 rounded-lg flex items-center justify-center border border-[#E6E5E0] dark:border-[#2A2D34] text-[#1C1B18] dark:text-[#F3F2EE] hover:bg-[#EFECE6] dark:hover:bg-[#252830] disabled:opacity-35 disabled:cursor-not-allowed transition-colors cursor-pointer"
                    >
                      <Minus className="w-3.5 h-3.5" />
                    </button>
                    <span
                      data-testid="cms-left-count"
                      className="w-8 text-center text-base font-semibold tabular-nums text-[#1C1B18] dark:text-[#F3F2EE]"
                    >
                      {cmsLeft}
                    </span>
                    <button
                      type="button"
                      aria-label="Increase CMS left"
                      disabled={cmsLeft >= MAX_CMS_TARGET}
                      onClick={() => handleAdjustLeft(1)}
                      className="w-7 h-7 rounded-lg flex items-center justify-center border border-[#E6E5E0] dark:border-[#2A2D34] text-[#1C1B18] dark:text-[#F3F2EE] hover:bg-[#EFECE6] dark:hover:bg-[#252830] disabled:opacity-35 disabled:cursor-not-allowed transition-colors cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            </div>

            {/* Self Assessments */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-medium uppercase tracking-wider text-[#6B6860] dark:text-[#98968E]">
                  Self Assessments
                </span>
                <span className="text-[11px] tabular-nums text-[#6B6860] dark:text-[#98968E]">
                  {completedSAIds.length}/{state.selfAssessments.length} completed
                </span>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {state.selfAssessments.map((sa) => {
                  const isDone = completedSASet.has(sa.id);
                  return (
                    <button
                      key={sa.id}
                      type="button"
                      onClick={() => handleToggleSA(sa)}
                      aria-pressed={isDone}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-medium border transition-colors cursor-pointer ${
                        isDone
                          ? 'bg-emerald-50/60 dark:bg-emerald-950/25 border-emerald-200/70 dark:border-emerald-800/40 text-[#6B6860] dark:text-[#98968E]'
                          : 'bg-white dark:bg-[#111214] border-[#E6E5E0] dark:border-[#2A2D34] text-[#1C1B18] dark:text-[#F3F2EE] hover:border-[#C9C7BE] dark:hover:border-[#3D414C]'
                      }`}
                    >
                      {isDone ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                          <span className="line-through">{sa.name}</span>
                          <span className="text-[10px] text-emerald-700 dark:text-emerald-300 no-underline">
                            Done
                          </span>
                        </>
                      ) : (
                        <>
                          <span>{sa.name}</span>
                          <span className="text-[10px] tabular-nums text-[#6B6860] dark:text-[#98968E]">
                            · {sa.durationDays}d
                          </span>
                        </>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          </section>
        </div>

        {/* Footer: Live Preview + Action */}
        <div className="px-5 py-3.5 bg-white dark:bg-[#181A1E] border-t border-[#E6E5E0] dark:border-[#2A2D34] space-y-3 shrink-0">
          {/* Live 1-line capacity preview */}
          {isTight ? (
            <div className="flex items-start gap-2 px-3 py-2 rounded-xl bg-amber-50/90 dark:bg-amber-950/35 border border-amber-200/80 dark:border-amber-800/50 text-xs text-amber-900 dark:text-amber-200 leading-relaxed">
              <AlertCircle className="w-3.5 h-3.5 mt-0.5 shrink-0 text-amber-600 dark:text-amber-400" />
              <span className="tabular-nums">{tightSummary}</span>
            </div>
          ) : (
            <div className="px-3 py-2 rounded-xl bg-[#FAF9F6] dark:bg-[#111214] border border-[#E6E5E0] dark:border-[#2A2D34] text-xs text-[#5C5A52] dark:text-[#A3A199] tabular-nums leading-relaxed">
              Spreading{' '}
              <span className="font-medium text-[#1C1B18] dark:text-[#F3F2EE]">
                {preview.cmsRemaining} CMS
              </span>{' '}
              ({preview.cmsDaysNeeded}d) +{' '}
              <span className="font-medium text-[#1C1B18] dark:text-[#F3F2EE]">
                {preview.saRemainingCount}{' '}
                {preview.saRemainingCount === 1 ? 'SA' : 'SAs'}
              </span>{' '}
              ({preview.saDaysNeeded}d) across{' '}
              <span className="font-medium text-[#1C1B18] dark:text-[#F3F2EE]">
                {preview.remainingStudyDays} study days
              </span>{' '}
              · {preview.bufferDaysProjected}d buffer
            </div>
          )}

          {/* Controls Row */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="inline-flex items-center gap-2 text-xs text-[#5C5A52] dark:text-[#A3A199] select-none cursor-pointer">
              <input
                type="checkbox"
                checked={keepPinnedFuture}
                onChange={(e) => setKeepPinnedFuture(e.target.checked)}
                className="w-3.5 h-3.5 rounded border-[#C9C7BE] dark:border-[#3D414C] accent-[#1C1B18] dark:accent-[#F3F2EE] cursor-pointer"
              />
              <span>Keep pinned future days</span>
            </label>

            <div className="flex items-center gap-2 ml-auto">
              <button
                type="button"
                onClick={onClose}
                className="px-3.5 py-1.5 rounded-xl text-xs font-medium text-[#5C5A52] dark:text-[#A3A199] hover:text-[#1C1B18] dark:hover:text-[#F3F2EE] hover:bg-[#EFECE6] dark:hover:bg-[#252830] transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleApply}
                className="px-4 py-1.5 rounded-xl text-xs font-medium bg-[#1C1B18] dark:bg-[#F3F2EE] text-[#FAF9F6] dark:text-[#111214] hover:opacity-90 transition-opacity cursor-pointer"
              >
                Rebalance Schedule
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

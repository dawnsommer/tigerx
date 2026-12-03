import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  ChevronDown,
  ChevronUp,
  Plus,
  RefreshCw,
  RotateCcw,
  Sparkles,
  X,
  Check,
  Calendar,
} from 'lucide-react';
import type {
  AutoSpreadRules,
  ISODate,
  OverflowFillMode,
  PlannerConfig,
  PlannerState,
  SACategory,
  SAPlacementMode,
  ScheduleStats,
  SelfAssessment,
} from '../types/planner';
import { ACCENT_STYLES } from '../data/defaults';
import { enumerateDates, formatShortDate } from '../engine/dates';
import {
  autoSpreadSchedule,
  computeScheduleStats,
  resolveLeaveBreakBridges,
} from '../engine/scheduler';

export interface ResourcesRulesViewProps {
  state: PlannerState;
  stats: ScheduleStats;
  onUpdateConfig: (patch: Partial<PlannerConfig>) => void;
  onUpdateRules: (patch: Partial<AutoSpreadRules>) => void;
  onToggleLeaveDate: (date: ISODate) => void;
  onAddSA: (sa: Omit<SelfAssessment, 'id'>) => void;
  onUpdateSA: (id: string, patch: Partial<SelfAssessment>) => void;
  onDeleteSA: (id: string) => void;
  onReorderSAs: (fromIndex: number, toIndex: number) => void;
  onRunAutoSpread: (options?: { ignorePins?: boolean }) => void;
  onGoToBroadcast: () => void;
}

const SA_CATEGORIES: SACategory[] = ['NBME', 'UWSA', 'F120', 'AMBOSS SA'];

export const ResourcesRulesView: React.FC<ResourcesRulesViewProps> = ({
  state,
  stats,
  onUpdateConfig,
  onUpdateRules,
  onToggleLeaveDate,
  onAddSA,
  onUpdateSA,
  onDeleteSA,
  onReorderSAs,
  onRunAutoSpread,
  onGoToBroadcast,
}) => {
  const { config, dayTypes, selfAssessments } = state;
  const { rules } = config;

  // Leave date pickers
  const [singleLeaveDate, setSingleLeaveDate] = useState<ISODate>('');
  const [rangeStart, setRangeStart] = useState<ISODate>('');
  const [rangeEnd, setRangeEnd] = useState<ISODate>('');
  const [showRangePicker, setShowRangePicker] = useState(false);

  // Cycle pattern add-step selector
  const [addingStep, setAddingStep] = useState(false);

  // New SA form state
  const [newSAName, setNewSAName] = useState('');
  const [newSACategory, setNewSACategory] = useState<SACategory>('NBME');
  const [newSADuration, setNewSADuration] = useState<1 | 2>(2);

  const dayTypeMap = useMemo(() => {
    const map = new Map(dayTypes.map((dt) => [dt.id, dt]));
    return map;
  }, [dayTypes]);

  // Day types eligible for the repeating study cycle
  const cycleDayTypes = useMemo(
    () =>
      dayTypes.filter(
        (dt) =>
          dt.role !== 'leave' &&
          dt.role !== 'exam' &&
          dt.role !== 'sa' &&
          dt.id !== 'sa-take' &&
          dt.id !== 'sa-review'
      ),
    [dayTypes]
  );

  const sortedLeaveDates = useMemo(
    () => [...config.leaveDates].sort(),
    [config.leaveDates]
  );

  const saSummary = useMemo(() => {
    const total = selfAssessments.length;
    const twoDayCount = selfAssessments.filter((s) => s.durationDays === 2).length;
    const oneDayCount = selfAssessments.filter((s) => s.durationDays === 1).length;
    const saDaysRequired = twoDayCount * 2 + oneDayCount;
    return { total, twoDayCount, oneDayCount, saDaysRequired };
  }, [selfAssessments]);

  const cmsDaysAtTwoPerDay = Math.ceil(config.cmsTargetCount / 2);

  const leaveBridgePreviewDates = useMemo(() => {
    const bridges = resolveLeaveBreakBridges(
      config.leaveDates,
      config.startDate,
      config.examDate,
      rules,
      dayTypeMap
    );
    return Array.from(bridges).sort();
  }, [config.leaveDates, config.startDate, config.examDate, rules, dayTypeMap]);

  const projectedStats = useMemo(() => {
    return computeScheduleStats(autoSpreadSchedule(state, { ignorePins: false }));
  }, [state]);

  const projectedTight =
    projectedStats.cmsShortfall > 0 || projectedStats.unplacedSAs.length > 0;

  const handleAddSingleLeave = () => {
    if (!singleLeaveDate) return;
    if (!config.leaveDates.includes(singleLeaveDate)) {
      onToggleLeaveDate(singleLeaveDate);
    }
    setSingleLeaveDate('');
  };

  const handleAddLeaveRange = () => {
    if (!rangeStart || !rangeEnd) return;
    const start = rangeStart <= rangeEnd ? rangeStart : rangeEnd;
    const end = rangeStart <= rangeEnd ? rangeEnd : rangeStart;
    const dates = enumerateDates(start, end)
      .slice(0, 60)
      .filter((d) => d !== config.examDate);
    if (dates.length > 0) {
      const merged = Array.from(new Set([...config.leaveDates, ...dates])).sort();
      onUpdateConfig({ leaveDates: merged });
    }
    setRangeStart('');
    setRangeEnd('');
    setShowRangePicker(false);
  };

  const handleCycleSlotChange = (index: number, newDayTypeId: string) => {
    const next = [...rules.cyclePattern];
    next[index] = newDayTypeId;
    onUpdateRules({ cyclePattern: next });
  };

  const handleRemoveCycleSlot = (index: number) => {
    if (rules.cyclePattern.length <= 1) return;
    const next = rules.cyclePattern.filter((_, i) => i !== index);
    onUpdateRules({ cyclePattern: next });
  };

  const handleAddCycleSlot = (dayTypeId: string) => {
    onUpdateRules({ cyclePattern: [...rules.cyclePattern, dayTypeId] });
    setAddingStep(false);
  };

  const applyCyclePreset = (pattern: string[]) => {
    const valid = pattern.filter((id) => dayTypeMap.has(id));
    if (valid.length > 0) {
      onUpdateRules({ cyclePattern: valid });
    }
  };

  const handleAddSASubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newSAName.trim();
    if (!trimmed) return;
    onAddSA({
      name: trimmed,
      category: newSACategory,
      durationDays: newSADuration,
      completed: false,
    });
    setNewSAName('');
  };

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 py-8 pb-28 space-y-6">
      {/* Page Intro */}
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-[#1C1B18] dark:text-[#F3F2EE]">
          Resources &amp; Auto-Spread Rules
        </h1>
        <p className="mt-1 text-sm text-[#6B6962] dark:text-[#9A9CA3]">
          Configure your exam runway, leave days, CMS target, repeating study rhythm, and self-assessments.
        </p>
      </div>

      {/* SECTION 1: Exam Timeline & Leave Days */}
      <section className="bg-white dark:bg-[#181A1E] border border-[#E6E5E0] dark:border-[#2A2D34] rounded-2xl p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-[#1C1B18] dark:text-[#F3F2EE]">
              Exam Timeline &amp; Leave Days
            </h2>
            <p className="text-xs text-[#6B6962] dark:text-[#9A9CA3] mt-0.5">
              Leave days are always protected from CMS forms and Self Assessments.
            </p>
          </div>
          <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-[#FAF9F6] dark:bg-[#111214] border border-[#E6E5E0] dark:border-[#2A2D34] text-xs font-medium text-[#4A4842] dark:text-[#C4C6CC] tabular-nums">
            <Calendar className="w-3.5 h-3.5 text-[#6B6962] dark:text-[#9A9CA3]" />
            <span>{stats.studyDaysAvailable} study days</span>
            <span className="text-[#C8C6BE] dark:text-[#3A3E48]">·</span>
            <span>{stats.leaveDaysCount} leave days</span>
          </div>
        </div>

        {/* Inputs: Exam Name, Start Date, Exam Date */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-medium text-[#6B6962] dark:text-[#9A9CA3] mb-1.5">
              Exam Name
            </label>
            <input
              type="text"
              value={config.examName}
              onChange={(e) => onUpdateConfig({ examName: e.target.value })}
              className="w-full px-3 py-2 text-sm rounded-xl bg-[#FAF9F6] dark:bg-[#111214] border border-[#E6E5E0] dark:border-[#2A2D34] text-[#1C1B18] dark:text-[#F3F2EE] focus:outline-none focus:ring-2 focus:ring-[#1C1B18]/15 dark:focus:ring-[#F3F2EE]/20"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#6B6962] dark:text-[#9A9CA3] mb-1.5">
              Start Date
            </label>
            <input
              type="date"
              value={config.startDate}
              max={config.examDate}
              onChange={(e) => {
                if (e.target.value) onUpdateConfig({ startDate: e.target.value });
              }}
              className="w-full px-3 py-2 text-sm rounded-xl bg-[#FAF9F6] dark:bg-[#111214] border border-[#E6E5E0] dark:border-[#2A2D34] text-[#1C1B18] dark:text-[#F3F2EE] tabular-nums focus:outline-none focus:ring-2 focus:ring-[#1C1B18]/15 dark:focus:ring-[#F3F2EE]/20"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#6B6962] dark:text-[#9A9CA3] mb-1.5">
              Exam Date
            </label>
            <input
              type="date"
              value={config.examDate}
              min={config.startDate}
              onChange={(e) => {
                if (e.target.value) onUpdateConfig({ examDate: e.target.value });
              }}
              className="w-full px-3 py-2 text-sm rounded-xl bg-[#FAF9F6] dark:bg-[#111214] border border-[#E6E5E0] dark:border-[#2A2D34] text-[#1C1B18] dark:text-[#F3F2EE] tabular-nums focus:outline-none focus:ring-2 focus:ring-[#1C1B18]/15 dark:focus:ring-[#F3F2EE]/20"
            />
          </div>
        </div>

        {/* Leave Days Pills + Picker */}
        <div className="pt-3 border-t border-[#E6E5E0] dark:border-[#2A2D34] space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-[#6B6962] dark:text-[#9A9CA3]">
              Scheduled Leave / Rest Days
            </span>
            <button
              type="button"
              onClick={() => setShowRangePicker((v) => !v)}
              className="text-xs font-medium text-[#4A4842] dark:text-[#C4C6CC] hover:text-[#1C1B18] dark:hover:text-[#F3F2EE] underline underline-offset-2 cursor-pointer"
            >
              {showRangePicker ? 'Hide range picker' : '+ Add date range'}
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {sortedLeaveDates.length === 0 ? (
              <span className="text-xs italic text-[#9C9A92] dark:text-[#787A82]">
                No leave days scheduled.
              </span>
            ) : (
              sortedLeaveDates.map((d) => (
                <span
                  key={d}
                  className="inline-flex items-center gap-1.5 pl-2.5 pr-1.5 py-1 rounded-lg bg-[#FAF9F6] dark:bg-[#111214] border border-[#E6E5E0] dark:border-[#2A2D34] text-xs font-medium text-[#1C1B18] dark:text-[#F3F2EE] tabular-nums"
                >
                  {formatShortDate(d)}
                  <button
                    type="button"
                    onClick={() => onToggleLeaveDate(d)}
                    aria-label={`Remove leave day ${d}`}
                    className="p-0.5 rounded hover:bg-[#E6E5E0] dark:hover:bg-[#2A2D34] text-[#6B6962] dark:text-[#9A9CA3] transition-colors cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </span>
              ))
            )}
          </div>

          {/* Single Date Add */}
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <input
              type="date"
              value={singleLeaveDate}
              min={config.startDate}
              max={config.examDate}
              onChange={(e) => setSingleLeaveDate(e.target.value)}
              className="px-2.5 py-1.5 text-xs rounded-xl bg-[#FAF9F6] dark:bg-[#111214] border border-[#E6E5E0] dark:border-[#2A2D34] text-[#1C1B18] dark:text-[#F3F2EE] tabular-nums focus:outline-none"
            />
            <button
              type="button"
              onClick={handleAddSingleLeave}
              disabled={!singleLeaveDate}
              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-xl border border-[#E6E5E0] dark:border-[#2A2D34] text-[#1C1B18] dark:text-[#F3F2EE] hover:bg-[#F3F2EE] dark:hover:bg-[#23262D] disabled:opacity-40 transition-colors cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Leave Day
            </button>
          </div>

          {/* Quick Range Add */}
          {showRangePicker && (
            <div className="flex flex-wrap items-center gap-2 p-3 rounded-xl bg-[#FAF9F6] dark:bg-[#111214] border border-[#E6E5E0] dark:border-[#2A2D34]">
              <span className="text-xs text-[#6B6962] dark:text-[#9A9CA3]">From</span>
              <input
                type="date"
                value={rangeStart}
                min={config.startDate}
                max={config.examDate}
                onChange={(e) => setRangeStart(e.target.value)}
                className="px-2.5 py-1 text-xs rounded-lg bg-white dark:bg-[#181A1E] border border-[#E6E5E0] dark:border-[#2A2D34] text-[#1C1B18] dark:text-[#F3F2EE] tabular-nums"
              />
              <span className="text-xs text-[#6B6962] dark:text-[#9A9CA3]">to</span>
              <input
                type="date"
                value={rangeEnd}
                min={rangeStart || config.startDate}
                max={config.examDate}
                onChange={(e) => setRangeEnd(e.target.value)}
                className="px-2.5 py-1 text-xs rounded-lg bg-white dark:bg-[#181A1E] border border-[#E6E5E0] dark:border-[#2A2D34] text-[#1C1B18] dark:text-[#F3F2EE] tabular-nums"
              />
              <button
                type="button"
                onClick={handleAddLeaveRange}
                disabled={!rangeStart || !rangeEnd}
                className="px-3 py-1 text-xs font-medium rounded-lg bg-[#1C1B18] text-[#FAF9F6] dark:bg-[#F3F2EE] dark:text-[#111214] disabled:opacity-40 cursor-pointer"
              >
                Add Range
              </button>
            </div>
          )}
        </div>
      </section>

      {/* SECTION 2: CMS Forms Target */}
      <section className="bg-white dark:bg-[#181A1E] border border-[#E6E5E0] dark:border-[#2A2D34] rounded-2xl p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-[#1C1B18] dark:text-[#F3F2EE]">
              CMS Forms Target
            </h2>
            <p className="text-xs text-[#6B6962] dark:text-[#9A9CA3] mt-0.5">
              Adjust total shelf practice forms (e.g. 30 base ± 9) and auto-spread will renumber sequentially.
            </p>
          </div>
          <span className="text-xs font-medium text-[#4A4842] dark:text-[#C4C6CC] bg-[#FAF9F6] dark:bg-[#111214] border border-[#E6E5E0] dark:border-[#2A2D34] px-3 py-1.5 rounded-full tabular-nums">
            {cmsDaysAtTwoPerDay} days at 2 CMS/day
          </span>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center gap-4">
          {/* Stepper */}
          <div className="inline-flex items-center rounded-xl border border-[#E6E5E0] dark:border-[#2A2D34] bg-[#FAF9F6] dark:bg-[#111214] p-1 shrink-0 self-start">
            <button
              type="button"
              onClick={() =>
                onUpdateConfig({
                  cmsTargetCount: Math.max(0, config.cmsTargetCount - 1),
                })
              }
              aria-label="Decrease CMS target"
              className="w-8 h-8 rounded-lg flex items-center justify-center text-sm font-medium text-[#4A4842] dark:text-[#C4C6CC] hover:bg-white dark:hover:bg-[#23262D] transition-colors cursor-pointer"
            >
              −
            </button>
            <input
              type="number"
              min={0}
              max={60}
              value={config.cmsTargetCount}
              onChange={(e) => {
                const v = Math.max(0, Math.min(60, Number(e.target.value) || 0));
                onUpdateConfig({ cmsTargetCount: v });
              }}
              aria-label="CMS target count"
              className="w-14 text-center text-base font-semibold bg-transparent text-[#1C1B18] dark:text-[#F3F2EE] tabular-nums focus:outline-none"
            />
            <button
              type="button"
              onClick={() =>
                onUpdateConfig({
                  cmsTargetCount: Math.min(60, config.cmsTargetCount + 1),
                })
              }
              aria-label="Increase CMS target"
              className="w-8 h-8 rounded-lg flex items-center justify-center text-sm font-medium text-[#4A4842] dark:text-[#C4C6CC] hover:bg-white dark:hover:bg-[#23262D] transition-colors cursor-pointer"
            >
              +
            </button>
          </div>

          {/* Slider */}
          <div className="flex-1 flex items-center gap-3">
            <span className="text-xs text-[#9C9A92] tabular-nums">0</span>
            <input
              type="range"
              min={0}
              max={60}
              value={Math.min(60, config.cmsTargetCount)}
              onChange={(e) =>
                onUpdateConfig({ cmsTargetCount: Number(e.target.value) })
              }
              className="flex-1 accent-[#1C1B18] dark:accent-[#F3F2EE] cursor-pointer"
            />
            <span className="text-xs text-[#9C9A92] tabular-nums">60</span>
          </div>

          {/* Quick preset chips */}
          <div className="flex items-center gap-1.5 shrink-0">
            {[
              { label: '21 (-9)', value: 21 },
              { label: '30 (Base)', value: 30 },
              { label: '39 (+9)', value: 39 },
            ].map((preset) => {
              const active = config.cmsTargetCount === preset.value;
              return (
                <button
                  key={preset.value}
                  type="button"
                  onClick={() => onUpdateConfig({ cmsTargetCount: preset.value })}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-medium tabular-nums transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#1C1B18] text-[#FAF9F6] dark:bg-[#F3F2EE] dark:text-[#111214]'
                      : 'bg-[#FAF9F6] dark:bg-[#111214] border border-[#E6E5E0] dark:border-[#2A2D34] text-[#4A4842] dark:text-[#C4C6CC] hover:bg-[#F3F2EE] dark:hover:bg-[#23262D]'
                  }`}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* SECTION 3: Study Rhythm Cycle (Auto-Spread Rule) */}
      <section className="bg-white dark:bg-[#181A1E] border border-[#E6E5E0] dark:border-[#2A2D34] rounded-2xl p-6 space-y-5">
        <div>
          <h2 className="text-base font-semibold text-[#1C1B18] dark:text-[#F3F2EE]">
            Study Rhythm Cycle
          </h2>
          <p className="text-xs text-[#6B6962] dark:text-[#9A9CA3] mt-0.5">
            Repeating day sequence placed on open study days around your Self Assessments and Leave days.
          </p>
        </div>

        {/* Visual Sequence Builder */}
        <div className="p-4 rounded-xl bg-[#FAF9F6] dark:bg-[#111214] border border-[#E6E5E0] dark:border-[#2A2D34] space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            {rules.cyclePattern.map((dtId, idx) => {
              const dt = dayTypeMap.get(dtId);
              const accent = dt ? ACCENT_STYLES[dt.color] : ACCENT_STYLES.stone;

              return (
                <React.Fragment key={`${dtId}-${idx}`}>
                  <div
                    className={`inline-flex items-center gap-1.5 pl-2.5 pr-1.5 py-1.5 rounded-xl border ${accent.bg} ${accent.border}`}
                  >
                    <span className="text-[11px] font-mono text-[#6B6962] dark:text-[#9A9CA3] tabular-nums">
                      {idx + 1}.
                    </span>
                    <select
                      value={dtId}
                      onChange={(e) => handleCycleSlotChange(idx, e.target.value)}
                      aria-label={`Cycle step ${idx + 1}`}
                      className={`text-xs font-medium bg-transparent focus:outline-none cursor-pointer ${accent.text}`}
                    >
                      {cycleDayTypes.map((opt) => (
                        <option
                          key={opt.id}
                          value={opt.id}
                          className="bg-white dark:bg-[#181A1E] text-[#1C1B18] dark:text-[#F3F2EE]"
                        >
                          {opt.shortName || opt.name}
                        </option>
                      ))}
                    </select>
                    {rules.cyclePattern.length > 1 && (
                      <button
                        type="button"
                        onClick={() => handleRemoveCycleSlot(idx)}
                        aria-label={`Remove cycle step ${idx + 1}`}
                        className="p-0.5 rounded hover:bg-black/5 dark:hover:bg-white/10 text-[#6B6962] dark:text-[#9A9CA3] cursor-pointer"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                  {idx < rules.cyclePattern.length - 1 && (
                    <ArrowRight className="w-3.5 h-3.5 text-[#9C9A92] dark:text-[#666972] shrink-0" />
                  )}
                </React.Fragment>
              );
            })}

            {/* + Add Step */}
            {addingStep ? (
              <div className="inline-flex items-center gap-1">
                <select
                  autoFocus
                  defaultValue=""
                  onChange={(e) => {
                    if (e.target.value) handleAddCycleSlot(e.target.value);
                  }}
                  onBlur={() => setAddingStep(false)}
                  className="px-2.5 py-1.5 text-xs rounded-xl bg-white dark:bg-[#181A1E] border border-[#1C1B18]/30 dark:border-[#F3F2EE]/30 text-[#1C1B18] dark:text-[#F3F2EE] focus:outline-none"
                >
                  <option value="" disabled>
                    Choose day type...
                  </option>
                  {cycleDayTypes.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.name}
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setAddingStep(true)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-dashed border-[#C8C6BE] dark:border-[#3A3E48] text-xs font-medium text-[#6B6962] dark:text-[#9A9CA3] hover:text-[#1C1B18] dark:hover:text-[#F3F2EE] hover:border-[#9C9A92] transition-colors cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Step
              </button>
            )}
          </div>

          {/* Quick Rhythm Presets */}
          <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[#E6E5E0]/70 dark:border-[#2A2D34]/70">
            <span className="text-[11px] font-medium text-[#9C9A92] dark:text-[#787A82]">
              Presets:
            </span>
            <button
              type="button"
              onClick={() =>
                applyCyclePreset([
                  'cms-book',
                  'cms-book',
                  'amboss',
                  'cms-book',
                  'cms-sketchy',
                  'amboss',
                ])
              }
              className="px-2.5 py-1 rounded-lg text-xs bg-white dark:bg-[#181A1E] border border-[#E6E5E0] dark:border-[#2A2D34] text-[#4A4842] dark:text-[#C4C6CC] hover:bg-[#F3F2EE] dark:hover:bg-[#23262D] transition-colors cursor-pointer"
            >
              2 CMS (Book/Sketchy mix) + 1 AMBOSS
            </button>
            <button
              type="button"
              onClick={() => applyCyclePreset(['cms-book', 'cms-book', 'amboss'])}
              className="px-2.5 py-1 rounded-lg text-xs bg-white dark:bg-[#181A1E] border border-[#E6E5E0] dark:border-[#2A2D34] text-[#4A4842] dark:text-[#C4C6CC] hover:bg-[#F3F2EE] dark:hover:bg-[#23262D] transition-colors cursor-pointer"
            >
              2 CMS (Book) + 1 AMBOSS
            </button>
            <button
              type="button"
              onClick={() => applyCyclePreset(['cms-book', 'amboss'])}
              className="px-2.5 py-1 rounded-lg text-xs bg-white dark:bg-[#181A1E] border border-[#E6E5E0] dark:border-[#2A2D34] text-[#4A4842] dark:text-[#C4C6CC] hover:bg-[#F3F2EE] dark:hover:bg-[#23262D] transition-colors cursor-pointer"
            >
              1 CMS + 1 AMBOSS
            </button>
          </div>
        </div>

        {/* Special Rhythms: Around NBMEs/SAs & Long Leave Breaks */}
        <div className="rounded-xl bg-[#FAF9F6] dark:bg-[#111214] border border-[#E6E5E0] dark:border-[#2A2D34] divide-y divide-[#E6E5E0]/75 dark:divide-[#2A2D34]/75">
          {/* Row 1: Pre-SA & Post-SA (2d) */}
          <div className="p-4 grid grid-cols-1 sm:grid-cols-2 gap-4">
            {/* Pre-SA Day */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="rule-pre-sa"
                  className="text-xs font-medium text-[#1C1B18] dark:text-[#F3F2EE]"
                >
                  Pre-NBME / SA Day
                </label>
                <span className="text-[11px] text-[#8A877E] dark:text-[#787A82]">
                  Day before each SA
                </span>
              </div>
              <div className="relative flex items-center">
                {rules.preSaDayTypeId && dayTypeMap.get(rules.preSaDayTypeId) && (
                  <span
                    className={`w-2 h-2 rounded-full absolute left-2.5 pointer-events-none ${
                      ACCENT_STYLES[dayTypeMap.get(rules.preSaDayTypeId)!.color].dot
                    }`}
                  />
                )}
                <select
                  id="rule-pre-sa"
                  value={rules.preSaDayTypeId ?? ''}
                  onChange={(e) =>
                    onUpdateRules({
                      preSaDayTypeId: e.target.value || null,
                    })
                  }
                  className={`w-full py-1.5 pr-3 text-xs font-medium rounded-lg bg-white dark:bg-[#181A1E] border border-[#E6E5E0] dark:border-[#2A2D34] text-[#1C1B18] dark:text-[#F3F2EE] focus:outline-none focus:ring-2 focus:ring-[#1C1B18]/15 dark:focus:ring-[#F3F2EE]/20 cursor-pointer ${
                    rules.preSaDayTypeId ? 'pl-6' : 'pl-2.5'
                  }`}
                >
                  <option value="">Normal cycle</option>
                  {cycleDayTypes.map((dt) => (
                    <option key={dt.id} value={dt.id}>
                      {dt.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Post-SA Day (2-day SAs only) */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="rule-post-sa"
                  className="text-xs font-medium text-[#1C1B18] dark:text-[#F3F2EE]"
                >
                  Post-NBME / SA Day
                </label>
                <span className="text-[11px] text-[#8A877E] dark:text-[#787A82]">
                  After 2-day SAs only
                </span>
              </div>
              <div className="relative flex items-center">
                {rules.postSaDayTypeId && dayTypeMap.get(rules.postSaDayTypeId) && (
                  <span
                    className={`w-2 h-2 rounded-full absolute left-2.5 pointer-events-none ${
                      ACCENT_STYLES[dayTypeMap.get(rules.postSaDayTypeId)!.color].dot
                    }`}
                  />
                )}
                <select
                  id="rule-post-sa"
                  value={rules.postSaDayTypeId ?? ''}
                  onChange={(e) =>
                    onUpdateRules({
                      postSaDayTypeId: e.target.value || null,
                    })
                  }
                  className={`w-full py-1.5 pr-3 text-xs font-medium rounded-lg bg-white dark:bg-[#181A1E] border border-[#E6E5E0] dark:border-[#2A2D34] text-[#1C1B18] dark:text-[#F3F2EE] focus:outline-none focus:ring-2 focus:ring-[#1C1B18]/15 dark:focus:ring-[#F3F2EE]/20 cursor-pointer ${
                    rules.postSaDayTypeId ? 'pl-6' : 'pl-2.5'
                  }`}
                >
                  <option value="">Normal cycle</option>
                  {cycleDayTypes.map((dt) => (
                    <option key={dt.id} value={dt.id}>
                      {dt.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          {/* Row 2: Multi-Day Leave Pattern */}
          <div className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="min-w-0">
              <label
                htmlFor="rule-leave-bridge"
                className="block text-xs font-medium text-[#1C1B18] dark:text-[#F3F2EE]"
              >
                In-Between Long Leaves
              </label>
              <p className="text-[11px] text-[#6B6962] dark:text-[#9A9CA3] mt-0.5 tabular-nums">
                {rules.leaveBridgeDayTypeId && dayTypeMap.get(rules.leaveBridgeDayTypeId) ? (
                  leaveBridgePreviewDates.length > 0 ? (
                    <>
                      Weaves{' '}
                      <span className="font-medium text-[#1C1B18] dark:text-[#F3F2EE]">
                        {dayTypeMap.get(rules.leaveBridgeDayTypeId)!.shortName}
                      </span>{' '}
                      into long leave stretches:{' '}
                      {leaveBridgePreviewDates.slice(0, 4).map(formatShortDate).join(', ')}
                      {leaveBridgePreviewDates.length > 4
                        ? ` +${leaveBridgePreviewDates.length - 4} more`
                        : ''}
                    </>
                  ) : (
                    'Active when a leave stretch is long enough to place a day in between.'
                  )
                ) : (
                  'Optionally weave a study/review day inside 3+ consecutive leave days.'
                )}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <div className="relative flex items-center">
                {rules.leaveBridgeDayTypeId &&
                  dayTypeMap.get(rules.leaveBridgeDayTypeId) && (
                    <span
                      className={`w-2 h-2 rounded-full absolute left-2.5 pointer-events-none ${
                        ACCENT_STYLES[
                          dayTypeMap.get(rules.leaveBridgeDayTypeId)!.color
                        ].dot
                      }`}
                    />
                  )}
                <select
                  id="rule-leave-bridge"
                  value={rules.leaveBridgeDayTypeId ?? ''}
                  onChange={(e) =>
                    onUpdateRules({
                      leaveBridgeDayTypeId: e.target.value || null,
                      ...(e.target.value && !rules.leaveBridgeEveryDays
                        ? { leaveBridgeEveryDays: 2 }
                        : {}),
                    })
                  }
                  className={`py-1.5 pr-3 text-xs font-medium rounded-lg bg-white dark:bg-[#181A1E] border border-[#E6E5E0] dark:border-[#2A2D34] text-[#1C1B18] dark:text-[#F3F2EE] focus:outline-none focus:ring-2 focus:ring-[#1C1B18]/15 dark:focus:ring-[#F3F2EE]/20 cursor-pointer ${
                    rules.leaveBridgeDayTypeId ? 'pl-6' : 'pl-2.5'
                  }`}
                >
                  <option value="">Keep all leave</option>
                  {cycleDayTypes.map((dt) => (
                    <option key={dt.id} value={dt.id}>
                      {dt.name}
                    </option>
                  ))}
                </select>
              </div>

              {rules.leaveBridgeDayTypeId && (
                <div className="inline-flex items-center gap-1.5">
                  <span className="text-[11px] text-[#8A877E] dark:text-[#787A82]">
                    after
                  </span>
                  <div
                    role="group"
                    aria-label="Leave days before bridge day"
                    className="inline-flex rounded-lg bg-white dark:bg-[#181A1E] p-0.5 border border-[#E6E5E0] dark:border-[#2A2D34] tabular-nums"
                  >
                    {([1, 2, 3] as const).map((n) => {
                      const active = (rules.leaveBridgeEveryDays ?? 2) === n;
                      return (
                        <button
                          key={n}
                          type="button"
                          onClick={() => onUpdateRules({ leaveBridgeEveryDays: n })}
                          className={`px-2 py-0.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                            active
                              ? 'bg-[#1C1B18] text-[#FAF9F6] dark:bg-[#F3F2EE] dark:text-[#111214]'
                              : 'text-[#6B6962] dark:text-[#9A9CA3] hover:text-[#1C1B18] dark:hover:text-[#F3F2EE]'
                          }`}
                        >
                          {n}d
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Rule Options Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {/* SA Spacing */}
          <div className="space-y-1.5">
            <span className="block text-xs font-medium text-[#6B6962] dark:text-[#9A9CA3]">
              Self Assessment Spacing
            </span>
            <div className="inline-flex w-full rounded-xl bg-[#FAF9F6] dark:bg-[#111214] p-1 border border-[#E6E5E0] dark:border-[#2A2D34]">
              {(
                [
                  { value: 'even', label: 'Evenly spaced' },
                  { value: 'backloaded', label: 'Back-loaded' },
                ] as { value: SAPlacementMode; label: string }[]
              ).map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => onUpdateRules({ saPlacement: opt.value })}
                  className={`flex-1 py-1.5 text-xs font-medium rounded-lg transition-colors cursor-pointer ${
                    rules.saPlacement === opt.value
                      ? 'bg-white dark:bg-[#23262D] text-[#1C1B18] dark:text-[#F3F2EE] shadow-2xs'
                      : 'text-[#6B6962] dark:text-[#9A9CA3] hover:text-[#1C1B18] dark:hover:text-[#F3F2EE]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Overflow Fill */}
          <div className="space-y-1.5">
            <span className="block text-xs font-medium text-[#6B6962] dark:text-[#9A9CA3]">
              Extra Buffer Days After CMS Completes
            </span>
            <div className="inline-flex w-full rounded-xl bg-[#FAF9F6] dark:bg-[#111214] p-1 border border-[#E6E5E0] dark:border-[#2A2D34]">
              {(
                [
                  { value: 'review', label: 'Review / Buffer' },
                  { value: 'amboss', label: 'Continue AMBOSS' },
                  { value: 'open', label: 'Leave Open' },
                ] as { value: OverflowFillMode; label: string }[]
              ).map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => onUpdateRules({ overflowFill: opt.value })}
                  className={`flex-1 py-1.5 text-xs font-medium rounded-lg transition-colors cursor-pointer ${
                    rules.overflowFill === opt.value
                      ? 'bg-white dark:bg-[#23262D] text-[#1C1B18] dark:text-[#F3F2EE] shadow-2xs'
                      : 'text-[#6B6962] dark:text-[#9A9CA3] hover:text-[#1C1B18] dark:hover:text-[#F3F2EE]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Anchor Final 1-Day SA Toggle */}
        <label className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-[#FAF9F6] dark:bg-[#111214] border border-[#E6E5E0] dark:border-[#2A2D34] cursor-pointer">
          <div>
            <div className="text-sm font-medium text-[#1C1B18] dark:text-[#F3F2EE]">
              Anchor final 1-day SA (Free 120) right before exam
            </div>
            <div className="text-xs text-[#6B6962] dark:text-[#9A9CA3]">
              Places your last 1-day practice test ~2 days before Exam Day, leaving a calm review day before the test.
            </div>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={rules.anchorFinalSAToPreExam}
            onClick={() =>
              onUpdateRules({
                anchorFinalSAToPreExam: !rules.anchorFinalSAToPreExam,
              })
            }
            className={`relative inline-flex h-6 w-11 shrink-0 rounded-full border-2 border-transparent transition-colors cursor-pointer ${
              rules.anchorFinalSAToPreExam
                ? 'bg-[#1C1B18] dark:bg-[#F3F2EE]'
                : 'bg-[#D8D6CE] dark:bg-[#323640]'
            }`}
          >
            <span
              className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white dark:bg-[#111214] shadow-xs transition-transform ${
                rules.anchorFinalSAToPreExam ? 'translate-x-5' : 'translate-x-0'
              }`}
            />
          </button>
        </label>
      </section>

      {/* SECTION 4: Self Assessments */}
      <section className="bg-white dark:bg-[#181A1E] border border-[#E6E5E0] dark:border-[#2A2D34] rounded-2xl p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-[#1C1B18] dark:text-[#F3F2EE]">
              Self Assessments
            </h2>
            <p className="text-xs text-[#6B6962] dark:text-[#9A9CA3] mt-0.5">
              Order determines chronological placement. Toggle 1d vs 2d (Take + Review) freely.
            </p>
          </div>
          <div className="text-xs font-medium text-[#4A4842] dark:text-[#C4C6CC] bg-[#FAF9F6] dark:bg-[#111214] border border-[#E6E5E0] dark:border-[#2A2D34] px-3 py-1.5 rounded-full tabular-nums">
            {saSummary.total} assessments · {saSummary.twoDayCount}×2d +{' '}
            {saSummary.oneDayCount}×1d = {saSummary.saDaysRequired} study days
          </div>
        </div>

        {/* Ordered SA List */}
        <div className="divide-y divide-[#E6E5E0] dark:divide-[#2A2D34] border border-[#E6E5E0] dark:border-[#2A2D34] rounded-xl overflow-hidden">
          {selfAssessments.map((sa, idx) => (
            <div
              key={sa.id}
              className={`flex flex-wrap sm:flex-nowrap items-center gap-2.5 px-3 py-2.5 transition-colors ${
                sa.completed
                  ? 'bg-[#FAF9F6]/70 dark:bg-[#14161A]/60'
                  : 'bg-white dark:bg-[#181A1E]'
              }`}
            >
              {/* Reorder arrows */}
              <div className="flex flex-col shrink-0">
                <button
                  type="button"
                  disabled={idx === 0}
                  onClick={() => onReorderSAs(idx, idx - 1)}
                  aria-label={`Move ${sa.name} up`}
                  className="p-0.5 text-[#9C9A92] hover:text-[#1C1B18] dark:hover:text-[#F3F2EE] disabled:opacity-25 cursor-pointer"
                >
                  <ChevronUp className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  disabled={idx === selfAssessments.length - 1}
                  onClick={() => onReorderSAs(idx, idx + 1)}
                  aria-label={`Move ${sa.name} down`}
                  className="p-0.5 text-[#9C9A92] hover:text-[#1C1B18] dark:hover:text-[#F3F2EE] disabled:opacity-25 cursor-pointer"
                >
                  <ChevronDown className="w-3.5 h-3.5" />
                </button>
              </div>

              {/* Completion checkbox */}
              <button
                type="button"
                onClick={() => onUpdateSA(sa.id, { completed: !sa.completed })}
                aria-label={`Mark ${sa.name} completed`}
                className={`w-4.5 h-4.5 rounded-md border flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
                  sa.completed
                    ? 'bg-[#1C1B18] border-[#1C1B18] text-white dark:bg-[#F3F2EE] dark:border-[#F3F2EE] dark:text-[#111214]'
                    : 'border-[#C8C6BE] dark:border-[#3A3E48] hover:border-[#6B6962]'
                }`}
              >
                {sa.completed && <Check className="w-3 h-3" strokeWidth={2.5} />}
              </button>

              {/* Editable Name */}
              <input
                type="text"
                value={sa.name}
                onChange={(e) => onUpdateSA(sa.id, { name: e.target.value })}
                aria-label="Self assessment name"
                className={`flex-1 min-w-[120px] text-sm font-medium bg-transparent border border-transparent hover:border-[#E6E5E0] dark:hover:border-[#2A2D34] focus:border-[#1C1B18]/25 dark:focus:border-[#F3F2EE]/25 focus:bg-[#FAF9F6] dark:focus:bg-[#111214] rounded-md px-1.5 py-0.5 focus:outline-none ${
                  sa.completed
                    ? 'line-through text-[#9C9A92] dark:text-[#787A82]'
                    : 'text-[#1C1B18] dark:text-[#F3F2EE]'
                }`}
              />

              {/* Category Dropdown */}
              <select
                value={sa.category}
                onChange={(e) =>
                  onUpdateSA(sa.id, { category: e.target.value as SACategory })
                }
                aria-label="Category"
                className="px-2 py-1 text-xs rounded-lg bg-[#FAF9F6] dark:bg-[#111214] border border-[#E6E5E0] dark:border-[#2A2D34] text-[#4A4842] dark:text-[#C4C6CC] focus:outline-none cursor-pointer"
              >
                {SA_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>

              {/* 1d | 2d Segmented Duration Toggle */}
              <div
                className="inline-flex rounded-lg bg-[#FAF9F6] dark:bg-[#111214] p-0.5 border border-[#E6E5E0] dark:border-[#2A2D34] shrink-0 tabular-nums"
                role="group"
                aria-label="Duration"
              >
                {([1, 2] as const).map((dur) => (
                  <button
                    key={dur}
                    type="button"
                    onClick={() => onUpdateSA(sa.id, { durationDays: dur })}
                    className={`px-2 py-0.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                      sa.durationDays === dur
                        ? 'bg-[#1C1B18] text-[#FAF9F6] dark:bg-[#F3F2EE] dark:text-[#111214]'
                        : 'text-[#6B6962] dark:text-[#9A9CA3] hover:text-[#1C1B18] dark:hover:text-[#F3F2EE]'
                    }`}
                  >
                    {dur}d
                  </button>
                ))}
              </div>

              {/* Compact Score Input */}
              <input
                type="text"
                value={sa.score ?? ''}
                onChange={(e) => onUpdateSA(sa.id, { score: e.target.value })}
                placeholder="Score"
                aria-label="Score"
                className="w-16 px-2 py-1 text-xs font-mono text-center rounded-lg bg-[#FAF9F6] dark:bg-[#111214] border border-[#E6E5E0] dark:border-[#2A2D34] text-[#1C1B18] dark:text-[#F3F2EE] placeholder:text-[#9C9A92] focus:outline-none tabular-nums"
              />

              {/* Delete */}
              <button
                type="button"
                onClick={() => onDeleteSA(sa.id)}
                aria-label={`Delete ${sa.name}`}
                className="p-1 rounded-lg text-[#9C9A92] hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 transition-colors cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          ))}
        </div>

        {/* Inline + Add Self Assessment Form */}
        <form
          onSubmit={handleAddSASubmit}
          className="flex flex-wrap items-center gap-2 pt-1"
        >
          <input
            type="text"
            value={newSAName}
            onChange={(e) => setNewSAName(e.target.value)}
            placeholder="+ Add Self Assessment (e.g. NBME 9, UWSA 2)..."
            className="flex-1 min-w-[200px] px-3 py-2 text-sm rounded-xl bg-[#FAF9F6] dark:bg-[#111214] border border-[#E6E5E0] dark:border-[#2A2D34] text-[#1C1B18] dark:text-[#F3F2EE] placeholder:text-[#9C9A92] focus:outline-none focus:ring-2 focus:ring-[#1C1B18]/15 dark:focus:ring-[#F3F2EE]/20"
          />
          <select
            value={newSACategory}
            onChange={(e) => setNewSACategory(e.target.value as SACategory)}
            aria-label="New self assessment category"
            className="px-2.5 py-2 text-xs rounded-xl bg-[#FAF9F6] dark:bg-[#111214] border border-[#E6E5E0] dark:border-[#2A2D34] text-[#4A4842] dark:text-[#C4C6CC] focus:outline-none cursor-pointer"
          >
            {SA_CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>
          <div className="inline-flex rounded-xl bg-[#FAF9F6] dark:bg-[#111214] p-0.5 border border-[#E6E5E0] dark:border-[#2A2D34] tabular-nums">
            {([1, 2] as const).map((dur) => (
              <button
                key={dur}
                type="button"
                onClick={() => setNewSADuration(dur)}
                className={`px-2.5 py-1.5 text-xs font-medium rounded-lg transition-colors cursor-pointer ${
                  newSADuration === dur
                    ? 'bg-white dark:bg-[#23262D] text-[#1C1B18] dark:text-[#F3F2EE] shadow-2xs'
                    : 'text-[#6B6962] dark:text-[#9A9CA3]'
                }`}
              >
                {dur}d
              </button>
            ))}
          </div>
          <button
            type="submit"
            disabled={!newSAName.trim()}
            className="inline-flex items-center gap-1 px-3.5 py-2 rounded-xl text-xs font-medium bg-[#1C1B18] text-[#FAF9F6] hover:bg-[#32312C] disabled:opacity-40 dark:bg-[#F3F2EE] dark:text-[#111214] dark:hover:bg-[#E2E0D8] transition-colors cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            Add
          </button>
        </form>
      </section>

      {/* Sticky Bottom Action Bar */}
      <div className="sticky bottom-4 z-20">
        <div className="bg-white/90 dark:bg-[#181A1E]/90 backdrop-blur-md border border-[#E6E5E0] dark:border-[#2A2D34] rounded-2xl px-4 py-3 shadow-sm flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs text-[#6B6962] dark:text-[#9A9CA3] tabular-nums">
            <Sparkles className="w-4 h-4 text-[#4A4842] dark:text-[#C4C6CC] shrink-0" />
            {projectedTight ? (
              <span className="text-amber-700 dark:text-amber-300 font-medium">
                Tight:{' '}
                {[
                  projectedStats.cmsShortfall > 0
                    ? `${projectedStats.cmsShortfall} CMS`
                    : null,
                  projectedStats.unplacedSAs.length > 0
                    ? `${projectedStats.unplacedSAs.length} ${
                        projectedStats.unplacedSAs.length === 1 ? 'SA' : 'SAs'
                      }`
                    : null,
                ]
                  .filter(Boolean)
                  .join(' & ')}{' '}
                short across {projectedStats.studyDaysAvailable} study days
              </span>
            ) : (
              <span>
                <strong className="font-medium text-[#1C1B18] dark:text-[#F3F2EE]">
                  {projectedStats.cmsScheduledForms}/{projectedStats.cmsTargetForms} CMS
                </strong>{' '}
                ·{' '}
                <strong className="font-medium text-[#1C1B18] dark:text-[#F3F2EE]">
                  {projectedStats.saScheduledCount}/{projectedStats.saTotalCount} SAs
                </strong>{' '}
                fit in {projectedStats.studyDaysAvailable}d
                {projectedStats.reviewDaysCount > 0 && (
                  <span> · {projectedStats.reviewDaysCount}d buffer/review</span>
                )}
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                onRunAutoSpread({ ignorePins: true });
                onGoToBroadcast();
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-medium border border-[#E6E5E0] dark:border-[#2A2D34] text-[#4A4842] dark:text-[#C4C6CC] hover:bg-[#F3F2EE] dark:hover:bg-[#23262D] transition-colors cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset &amp; Re-spread All
            </button>
            <button
              type="button"
              onClick={() => {
                onRunAutoSpread({ ignorePins: false });
                onGoToBroadcast();
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-medium bg-[#1C1B18] text-[#FAF9F6] hover:bg-[#32312C] dark:bg-[#F3F2EE] dark:text-[#111214] dark:hover:bg-[#E2E0D8] transition-colors cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Re-spread Open Days
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

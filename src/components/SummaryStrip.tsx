import React from 'react';
import {
  AlertTriangle,
  Calendar,
  Grid3X3,
  List,
  Minus,
  Plus,
  X,
} from 'lucide-react';
import type { BroadcastMode, DayType, ScheduleStats } from '../types/planner';
import { ACCENT_STYLES } from '../data/defaults';

export interface SummaryStripProps {
  stats: ScheduleStats;
  dayTypes: DayType[];
  cmsTargetCount: number;
  onChangeCmsTarget: (count: number) => void;
  onQuickSpread?: () => void;
  broadcastMode: BroadcastMode;
  onBroadcastModeChange: (mode: BroadcastMode) => void;
  activeBrushId: string | null;
  onSelectBrush: (dayTypeId: string | null) => void;
  spotlightFilter: string | null; // null | 'cms' | 'sa' | dayTypeId
  onSpotlightChange: (filter: string | null) => void;
}

const VIEW_MODES: { id: BroadcastMode; label: string; icon: React.ReactNode }[] = [
  { id: 'weeks', label: 'Weeks', icon: <Calendar className="w-3.5 h-3.5" /> },
  { id: 'wall', label: 'Wall', icon: <Grid3X3 className="w-3.5 h-3.5" /> },
  { id: 'agenda', label: 'Agenda', icon: <List className="w-3.5 h-3.5" /> },
];

export const SummaryStrip: React.FC<SummaryStripProps> = ({
  stats,
  dayTypes,
  cmsTargetCount,
  onChangeCmsTarget,
  onQuickSpread,
  broadcastMode,
  onBroadcastModeChange,
  activeBrushId,
  onSelectBrush,
  spotlightFilter,
  onSpotlightChange,
}) => {
  const paintableTypes = dayTypes.filter((dt) => dt.role !== 'exam');

  const adjustCms = (delta: number) => {
    const next = Math.max(0, Math.min(60, cmsTargetCount + delta));
    if (next !== cmsTargetCount) {
      onChangeCmsTarget(next);
    }
  };

  const cmsMismatch = stats.cmsScheduledForms !== stats.cmsTargetForms;

  return (
    <section
      aria-label="Schedule summary and controls"
      className="border-b border-[#E6E5E0]/80 dark:border-[#2A2D34]/80 bg-[#FAF9F6] dark:bg-[#111214]"
    >
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-3 space-y-2.5">
        {/* Row 1: Inline Metrics + Broadcast Mode Switcher */}
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2">
            {/* CMS Metric with inline - / + stepper */}
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white dark:bg-[#181A1E] border border-[#E6E5E0] dark:border-[#2A2D34] text-xs">
              <span className="text-[#7A776E] dark:text-[#8E8C84]">CMS</span>
              <span className="font-medium tabular-nums text-[#1C1B18] dark:text-[#F3F2EE]">
                {stats.cmsScheduledForms}/{stats.cmsTargetForms}
              </span>
              <div className="inline-flex items-center gap-0.5 ml-0.5 pl-1 border-l border-[#E6E5E0] dark:border-[#2A2D34]">
                <button
                  type="button"
                  onClick={() => adjustCms(-1)}
                  disabled={cmsTargetCount <= 0}
                  aria-label="Decrease CMS target"
                  className="w-4 h-4 inline-flex items-center justify-center rounded text-[#6B6860] dark:text-[#9A9890] hover:bg-[#EFECE6] dark:hover:bg-[#252830] hover:text-[#1C1B18] dark:hover:text-[#F3F2EE] disabled:opacity-35 cursor-pointer"
                >
                  <Minus className="w-2.5 h-2.5" />
                </button>
                <button
                  type="button"
                  onClick={() => adjustCms(1)}
                  disabled={cmsTargetCount >= 60}
                  aria-label="Increase CMS target"
                  className="w-4 h-4 inline-flex items-center justify-center rounded text-[#6B6860] dark:text-[#9A9890] hover:bg-[#EFECE6] dark:hover:bg-[#252830] hover:text-[#1C1B18] dark:hover:text-[#F3F2EE] disabled:opacity-35 cursor-pointer"
                >
                  <Plus className="w-2.5 h-2.5" />
                </button>
              </div>
              {stats.cmsShortfall > 0 && (
                <span className="inline-flex items-center gap-0.5 ml-0.5 px-1.5 py-0.5 rounded bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 text-[10px] font-medium tabular-nums">
                  <AlertTriangle className="w-2.5 h-2.5" />
                  -{stats.cmsShortfall}
                </span>
              )}
              {cmsMismatch && onQuickSpread && (
                <button
                  type="button"
                  onClick={onQuickSpread}
                  title="Auto-spread schedule to match new CMS target"
                  className="ml-0.5 px-1.5 py-0.5 rounded text-[10px] font-medium bg-[#1C1B18] text-[#FAF9F6] hover:bg-[#31302B] dark:bg-[#F3F2EE] dark:text-[#111214] dark:hover:bg-[#E2E0D8] transition-colors cursor-pointer"
                >
                  Apply
                </button>
              )}
            </div>

            {/* Self Assessments Metric */}
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white dark:bg-[#181A1E] border border-[#E6E5E0] dark:border-[#2A2D34] text-xs">
              <span className="text-[#7A776E] dark:text-[#8E8C84]">Self Assessments</span>
              <span className="font-medium tabular-nums text-[#1C1B18] dark:text-[#F3F2EE]">
                {stats.saScheduledCount}/{stats.saTotalCount}
              </span>
              <span className="text-[11px] tabular-nums text-[#8A877E] dark:text-[#7F7D76]">
                ({stats.saDaysScheduled}d)
              </span>
              {stats.unplacedSAs.length > 0 && (
                <span className="inline-flex items-center gap-0.5 ml-0.5 px-1.5 py-0.5 rounded bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 text-[10px] font-medium tabular-nums">
                  <AlertTriangle className="w-2.5 h-2.5" />
                  {stats.unplacedSAs.length} unplaced
                </span>
              )}
            </div>

            {/* AMBOSS Metric */}
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white dark:bg-[#181A1E] border border-[#E6E5E0] dark:border-[#2A2D34] text-xs">
              <span className="text-[#7A776E] dark:text-[#8E8C84]">AMBOSS</span>
              <span className="font-medium tabular-nums text-[#1C1B18] dark:text-[#F3F2EE]">
                {stats.ambossDaysCount}d
              </span>
            </div>

            {/* Leave Metric */}
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white dark:bg-[#181A1E] border border-[#E6E5E0] dark:border-[#2A2D34] text-xs">
              <span className="text-[#7A776E] dark:text-[#8E8C84]">Leave</span>
              <span className="font-medium tabular-nums text-[#1C1B18] dark:text-[#F3F2EE]">
                {stats.leaveDaysCount}d
              </span>
            </div>

            {/* Buffer Metric */}
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white dark:bg-[#181A1E] border border-[#E6E5E0] dark:border-[#2A2D34] text-xs">
              <span className="text-[#7A776E] dark:text-[#8E8C84]">Buffer</span>
              <span className="font-medium tabular-nums text-[#1C1B18] dark:text-[#F3F2EE]">
                {stats.reviewDaysCount}d
              </span>
            </div>

            {/* Completed Progress (only shown once user starts checking off days) */}
            {stats.completedDaysCount > 0 && (
              <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-50/80 dark:bg-emerald-950/35 border border-emerald-200/80 dark:border-emerald-800/50 text-xs">
                <span className="text-emerald-700 dark:text-emerald-300">Done</span>
                <span className="font-medium tabular-nums text-emerald-900 dark:text-emerald-200">
                  {stats.completedDaysCount}/{stats.studyDaysAvailable}
                </span>
              </div>
            )}
          </div>

          {/* Right: Broadcast Mode Switcher */}
          <div
            role="group"
            aria-label="Broadcast view mode"
            className="inline-flex items-center p-0.5 rounded-lg bg-[#EFECE6]/90 dark:bg-[#1B1D22] border border-[#E6E5E0]/80 dark:border-[#2A2D34]"
          >
            {VIEW_MODES.map((m) => {
              const active = broadcastMode === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => onBroadcastModeChange(m.id)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium transition-all cursor-pointer ${
                    active
                      ? 'bg-white dark:bg-[#282B33] text-[#1C1B18] dark:text-[#F3F2EE] shadow-2xs'
                      : 'text-[#6B6860] dark:text-[#9A9890] hover:text-[#1C1B18] dark:hover:text-[#F3F2EE]'
                  }`}
                >
                  {m.icon}
                  <span>{m.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Row 2: Quick Paint Brush + Spotlight Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 pt-0.5">
          {/* Paint Brush Pills */}
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-medium uppercase tracking-wider text-[#8A877E] dark:text-[#7D7B74] mr-0.5">
              Paint
            </span>

            {paintableTypes.map((dt) => {
              const style = ACCENT_STYLES[dt.color] ?? ACCENT_STYLES.stone;
              const isSelected = activeBrushId === dt.id;
              return (
                <button
                  key={dt.id}
                  type="button"
                  onClick={() => onSelectBrush(isSelected ? null : dt.id)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs transition-all cursor-pointer border ${
                    isSelected
                      ? 'bg-white dark:bg-[#242730] border-[#1C1B18] dark:border-[#F3F2EE] text-[#1C1B18] dark:text-[#F3F2EE] font-medium ring-1 ring-[#1C1B18] dark:ring-[#F3F2EE]'
                      : 'bg-white/70 dark:bg-[#181A1E] border-[#E6E5E0] dark:border-[#2A2D34] text-[#4C4A43] dark:text-[#B4B2AA] hover:border-[#C9C7BE] dark:hover:border-[#3D414C]'
                  }`}
                >
                  <span className={`w-2 h-2 rounded-full shrink-0 ${style.dot}`} />
                  <span>{dt.shortName}</span>
                </button>
              );
            })}

            {activeBrushId && (
              <span className="inline-flex items-center gap-1.5 ml-1 px-2 py-0.5 rounded-full bg-[#EFECE6] dark:bg-[#22252C] text-[11px] text-[#5C5A52] dark:text-[#A8A69E]">
                <span>Click or drag days to paint · Esc to exit</span>
                <button
                  type="button"
                  onClick={() => onSelectBrush(null)}
                  aria-label="Exit paint mode"
                  className="hover:text-[#1C1B18] dark:hover:text-[#F3F2EE] cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </button>
              </span>
            )}
          </div>

          {/* Spotlight Toggles */}
          <div className="flex items-center gap-1.5 shrink-0">
            <span className="text-[11px] font-medium uppercase tracking-wider text-[#8A877E] dark:text-[#7D7B74] mr-0.5">
              Spotlight
            </span>
            <div className="inline-flex items-center p-0.5 rounded-lg bg-[#EFECE6]/80 dark:bg-[#1B1D22] border border-[#E6E5E0]/80 dark:border-[#2A2D34]">
              {(
                [
                  { id: null, label: 'All' },
                  { id: 'cms', label: 'CMS' },
                  { id: 'sa', label: 'NBME / SA' },
                ] as const
              ).map((opt) => {
                const active = spotlightFilter === opt.id;
                return (
                  <button
                    key={opt.label}
                    type="button"
                    onClick={() =>
                      onSpotlightChange(opt.id === null ? null : active ? null : opt.id)
                    }
                    className={`px-2.5 py-0.5 rounded-md text-xs font-medium transition-all cursor-pointer ${
                      active
                        ? 'bg-white dark:bg-[#282B33] text-[#1C1B18] dark:text-[#F3F2EE] shadow-2xs'
                        : 'text-[#6B6860] dark:text-[#9A9890] hover:text-[#1C1B18] dark:hover:text-[#F3F2EE]'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};

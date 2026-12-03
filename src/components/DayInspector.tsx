import React, { useEffect, useState } from 'react';
import {
  ArrowLeftRight,
  Check,
  CheckCircle2,
  Pin,
  Plus,
  SkipForward,
  X,
} from 'lucide-react';
import type { DayPlan, DayType, ISODate, SelfAssessment } from '../types/planner';
import { ACCENT_STYLES } from '../data/defaults';
import { formatFullDate, formatShortDate, getDayOfWeek, getTodayISO } from '../engine/dates';

export interface DayInspectorProps {
  day: DayPlan | null;
  dayTypes: DayType[];
  selfAssessments: SelfAssessment[];
  allDates: ISODate[];
  onClose: () => void;
  onSetDayType: (date: ISODate, dayTypeId: string, options?: { pin?: boolean }) => void;
  onUpdateDay: (date: ISODate, patch: Partial<DayPlan>) => void;
  onTogglePin: (date: ISODate) => void;
  onToggleSkip: (date: ISODate) => void;
  onToggleComplete: (date: ISODate) => void;
  onToggleTask: (date: ISODate, taskId: string) => void;
  onAddTask: (date: ISODate, label: string) => void;
  onRemoveTask: (date: ISODate, taskId: string) => void;
  onAssignSA: (date: ISODate, saId: string | undefined, saPart?: 1 | 2) => void;
  onSwapDays: (dateA: ISODate, dateB: ISODate) => void;
}

const WEEKDAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export const DayInspector: React.FC<DayInspectorProps> = ({
  day,
  dayTypes,
  selfAssessments,
  allDates,
  onClose,
  onSetDayType,
  onUpdateDay,
  onTogglePin,
  onToggleSkip,
  onToggleComplete,
  onToggleTask,
  onAddTask,
  onRemoveTask,
  onAssignSA,
  onSwapDays,
}) => {
  const [newTaskLabel, setNewTaskLabel] = useState('');
  const [swapTarget, setSwapTarget] = useState<ISODate>('');

  useEffect(() => {
    setNewTaskLabel('');
    setSwapTarget('');
  }, [day?.date]);

  if (!day) return null;

  const currentType = dayTypes.find((dt) => dt.id === day.dayTypeId);
  const isExam = currentType?.role === 'exam';
  const isLeave = currentType?.role === 'leave';
  const isToday = day.date === getTodayISO();
  const selectableTypes = dayTypes.filter((dt) => dt.role !== 'exam');
  const selectedSA = day.saId
    ? selfAssessments.find((sa) => sa.id === day.saId)
    : undefined;

  const showCmsSection =
    !isExam &&
    ((currentType && currentType.cmsCount > 0) ||
      Boolean(day.cmsRange) ||
      Boolean(day.cmsLabel));

  const showSaSection =
    !isExam && (currentType?.role === 'sa' || Boolean(day.saId));

  const examDate = allDates[allDates.length - 1];
  const swappableDates = allDates.filter((d) => d !== day.date && d !== examDate);

  const handleAddTaskSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newTaskLabel.trim();
    if (!trimmed) return;
    onAddTask(day.date, trimmed);
    setNewTaskLabel('');
  };

  const handleSwap = () => {
    if (!swapTarget || swapTarget === day.date) return;
    onSwapDays(day.date, swapTarget);
    setSwapTarget('');
  };

  const cmsRangeText = day.cmsRange
    ? day.cmsRange[0] === day.cmsRange[1]
      ? `CMS #${day.cmsRange[0]}`
      : `CMS #${day.cmsRange[0]}–${day.cmsRange[1]}`
    : null;

  return (
    <>
      {/* Subtle click-away backdrop */}
      <div
        aria-hidden="true"
        onClick={onClose}
        className="fixed inset-0 z-40 bg-black/15 dark:bg-black/45 backdrop-blur-[1px] transition-opacity"
      />

      {/* Slide-over Drawer */}
      <aside
        aria-label="Day inspector"
        className="fixed top-0 right-0 bottom-0 z-50 w-full max-w-md bg-white dark:bg-[#181A1E] border-l border-[#E6E5E0] dark:border-[#2A2D34] shadow-2xl flex flex-col"
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-[#E6E5E0] dark:border-[#2A2D34] flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h2 className="text-[15px] font-semibold tracking-tight text-[#1C1B18] dark:text-[#F3F2EE] truncate">
                {formatFullDate(day.date)}
              </h2>
              {isToday && (
                <span className="text-[10px] font-medium px-1.5 py-0.5 rounded-full bg-[#EFECE6] dark:bg-[#252830] text-[#5C5A52] dark:text-[#A3A199]">
                  Today
                </span>
              )}
            </div>

            <div className="flex items-center flex-wrap gap-2 mt-2">
              {!isExam && !isLeave && (
                <button
                  type="button"
                  onClick={() => onTogglePin(day.date)}
                  title="Pinned — protected from Auto-Spread"
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                    day.pinned
                      ? 'bg-[#1C1B18] dark:bg-[#F3F2EE] text-[#FAF9F6] dark:text-[#111214] border-transparent'
                      : 'bg-transparent border-[#E6E5E0] dark:border-[#2A2D34] text-[#5C5A52] dark:text-[#A3A199] hover:border-[#C9C7BE] dark:hover:border-[#3D414C]'
                  }`}
                >
                  <Pin className="w-3 h-3" />
                  <span>{day.pinned ? 'Pinned' : 'Pin day'}</span>
                </button>
              )}

              {!isExam && !isLeave && (
                <button
                  type="button"
                  onClick={() => onToggleSkip(day.date)}
                  title={day.skipped ? 'Unmark skipped day' : 'Mark day as skipped'}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                    day.skipped
                      ? 'bg-[#EFECE6] dark:bg-[#252830] border-[#D6D3CB] dark:border-[#3A3E48] text-[#5C5A52] dark:text-[#C5C3BB]'
                      : 'bg-transparent border-[#E6E5E0] dark:border-[#2A2D34] text-[#5C5A52] dark:text-[#A3A199] hover:border-[#C9C7BE] dark:hover:border-[#3D414C]'
                  }`}
                >
                  <SkipForward className="w-3 h-3" />
                  <span>{day.skipped ? 'Skipped' : 'Skip'}</span>
                </button>
              )}

              {isLeave && (
                <span className="inline-flex items-center px-2.5 py-1 rounded-lg text-xs font-medium bg-rose-50/80 dark:bg-rose-950/30 border border-rose-200/80 dark:border-rose-800/50 text-rose-700 dark:text-rose-300">
                  Protected leave
                </span>
              )}

              <button
                type="button"
                onClick={() => onToggleComplete(day.date)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                  day.completed
                    ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800/70 text-emerald-700 dark:text-emerald-300'
                    : 'bg-transparent border-[#E6E5E0] dark:border-[#2A2D34] text-[#5C5A52] dark:text-[#A3A199] hover:border-[#C9C7BE] dark:hover:border-[#3D414C]'
                }`}
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>{day.completed ? 'Completed' : 'Mark complete'}</span>
              </button>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close inspector"
            className="h-8 w-8 inline-flex items-center justify-center rounded-lg text-[#7A776E] dark:text-[#8E8C84] hover:text-[#1C1B18] dark:hover:text-[#F3F2EE] hover:bg-[#F5F4F0] dark:hover:bg-[#22252C] transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto px-5 py-5 space-y-6">
          {/* Section 1: Day Type */}
          <section className="space-y-2.5">
            <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[#8A877E] dark:text-[#7D7B74]">
              Day Type
            </h3>

            {isExam ? (
              <div className="p-3.5 rounded-xl bg-[#FAF9F6] dark:bg-[#131519] border border-[#E6E5E0] dark:border-[#2A2D34] text-xs text-[#5C5A52] dark:text-[#A3A199] leading-relaxed">
                This date is anchored as your <strong className="text-[#1C1B18] dark:text-[#F3F2EE]">Exam Day</strong>. You can adjust the exam date anytime under <strong>Rules &amp; SAs</strong>.
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2">
                {selectableTypes.map((dt) => {
                  const style = ACCENT_STYLES[dt.color] ?? ACCENT_STYLES.stone;
                  const active = day.dayTypeId === dt.id;
                  return (
                    <button
                      key={dt.id}
                      type="button"
                      onClick={() => onSetDayType(day.date, dt.id, { pin: true })}
                      className={`px-3 py-2 rounded-lg border text-left text-xs transition-all flex items-center justify-between gap-2 cursor-pointer ${
                        active
                          ? 'bg-[#FAF9F6] dark:bg-[#22252E] border-[#1C1B18] dark:border-[#F3F2EE] text-[#1C1B18] dark:text-[#F3F2EE] font-medium'
                          : 'bg-white dark:bg-[#181A1E] border-[#E6E5E0] dark:border-[#2A2D34] text-[#4C4A43] dark:text-[#B4B2AA] hover:border-[#C9C7BE] dark:hover:border-[#3D414C]'
                      }`}
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <span className={`w-2 h-2 rounded-full shrink-0 ${style.dot}`} />
                        <span className="truncate">{dt.shortName}</span>
                      </span>
                      {active && <Check className="w-3.5 h-3.5 shrink-0" />}
                    </button>
                  );
                })}
              </div>
            )}
          </section>

          {/* Section 2: Contextual CMS / Self Assessment Slot */}
          {(showCmsSection || showSaSection) && (
            <section className="space-y-3 pt-1 border-t border-[#E6E5E0]/75 dark:border-[#2A2D34]/75">
              <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[#8A877E] dark:text-[#7D7B74] pt-4">
                {showSaSection ? 'Self Assessment Slot' : 'CMS Forms Slot'}
              </h3>

              {showCmsSection && (
                <div className="space-y-2">
                  <div className="flex items-center flex-wrap gap-2">
                    {cmsRangeText && (
                      <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-md bg-[#FAF9F6] dark:bg-[#131519] border border-[#E6E5E0] dark:border-[#2A2D34]">
                        <span className="text-[11px] text-[#7A776E] dark:text-[#8E8C84]">
                          Auto-numbered:
                        </span>
                        <span className="font-mono text-xs font-medium tabular-nums text-[#1C1B18] dark:text-[#F3F2EE]">
                          {cmsRangeText}
                        </span>
                      </div>
                    )}

                    {day.cmsDone !== undefined &&
                      currentType &&
                      day.cmsDone < currentType.cmsCount && (
                        <div className="inline-flex items-center px-2.5 py-1 rounded-md bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200/70 dark:border-amber-800/50 text-[11px] font-medium text-amber-800 dark:text-amber-300">
                          Partial: {day.cmsDone} of {currentType.cmsCount} completed
                        </div>
                      )}
                  </div>

                  <div>
                    <label
                      htmlFor="inspector-cms-label"
                      className="block text-xs text-[#6B6860] dark:text-[#9A9890] mb-1"
                    >
                      Custom form label (optional)
                    </label>
                    <input
                      id="inspector-cms-label"
                      type="text"
                      value={day.cmsLabel ?? ''}
                      onChange={(e) =>
                        onUpdateDay(day.date, {
                          cmsLabel: e.target.value.length > 0 ? e.target.value : undefined,
                        })
                      }
                      placeholder="e.g. Med Form 5 & 6"
                      className="w-full px-3 py-2 rounded-lg text-xs bg-[#FAF9F6] dark:bg-[#131519] border border-[#E6E5E0] dark:border-[#2A2D34] text-[#1C1B18] dark:text-[#F3F2EE] placeholder:text-[#A3A097] dark:placeholder:text-[#5F5D57] focus:outline-none focus:border-[#1C1B18] dark:focus:border-[#F3F2EE]"
                    />
                  </div>
                </div>
              )}

              {showSaSection && (
                <div className="space-y-2.5">
                  <div>
                    <label
                      htmlFor="inspector-sa-select"
                      className="block text-xs text-[#6B6860] dark:text-[#9A9890] mb-1"
                    >
                      Assigned Self Assessment
                    </label>
                    <select
                      id="inspector-sa-select"
                      value={day.saId ?? ''}
                      onChange={(e) => {
                        const nextId = e.target.value || undefined;
                        const nextSA = selfAssessments.find((s) => s.id === nextId);
                        const part: 1 | 2 =
                          nextSA?.durationDays === 1 ? 1 : (day.saPart ?? 1);
                        onAssignSA(day.date, nextId, nextId ? part : undefined);
                      }}
                      className="w-full px-3 py-2 rounded-lg text-xs bg-[#FAF9F6] dark:bg-[#131519] border border-[#E6E5E0] dark:border-[#2A2D34] text-[#1C1B18] dark:text-[#F3F2EE] focus:outline-none focus:border-[#1C1B18] dark:focus:border-[#F3F2EE]"
                    >
                      <option value="">None (unassigned)</option>
                      {selfAssessments.map((sa) => (
                        <option key={sa.id} value={sa.id}>
                          {sa.name} ({sa.durationDays}d · {sa.category})
                        </option>
                      ))}
                    </select>
                  </div>

                  {selectedSA && selectedSA.durationDays === 2 && (
                    <div className="flex items-center gap-1.5">
                      {([1, 2] as const).map((part) => {
                        const active = (day.saPart ?? 1) === part;
                        return (
                          <button
                            key={part}
                            type="button"
                            onClick={() => onAssignSA(day.date, selectedSA.id, part)}
                            className={`flex-1 py-1.5 px-3 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                              active
                                ? 'bg-[#1C1B18] dark:bg-[#F3F2EE] text-[#FAF9F6] dark:text-[#111214] border-transparent'
                                : 'bg-[#FAF9F6] dark:bg-[#131519] border-[#E6E5E0] dark:border-[#2A2D34] text-[#5C5A52] dark:text-[#A3A199]'
                            }`}
                          >
                            {part === 1 ? 'Day 1 (Take)' : 'Day 2 (Review)'}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </section>
          )}

          {/* Section 3: Work Attached to This Day */}
          <section className="space-y-2.5 pt-4 border-t border-[#E6E5E0]/75 dark:border-[#2A2D34]/75">
            <div className="flex items-center justify-between">
              <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[#8A877E] dark:text-[#7D7B74]">
                Work Attached to This Day
              </h3>
              {day.tasks.length > 0 && (
                <span className="text-[11px] tabular-nums text-[#8A877E] dark:text-[#7D7B74]">
                  {day.tasks.filter((t) => t.done).length}/{day.tasks.length}
                </span>
              )}
            </div>

            {day.tasks.length > 0 ? (
              <ul className="space-y-1.5">
                {day.tasks.map((task) => (
                  <li
                    key={task.id}
                    className="group flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg bg-[#FAF9F6] dark:bg-[#131519] border border-[#E6E5E0]/70 dark:border-[#2A2D34]/70"
                  >
                    <label className="flex items-center gap-2.5 flex-1 min-w-0 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={task.done}
                        onChange={() => onToggleTask(day.date, task.id)}
                        className="w-3.5 h-3.5 rounded border-[#CFCdc4] dark:border-[#434752] accent-[#1C1B18] dark:accent-[#F3F2EE] cursor-pointer shrink-0"
                      />
                      <span
                        className={`text-xs truncate ${
                          task.done
                            ? 'line-through text-[#9A978F] dark:text-[#6E6C66]'
                            : 'text-[#1C1B18] dark:text-[#F3F2EE]'
                        }`}
                      >
                        {task.label}
                      </span>
                    </label>
                    <button
                      type="button"
                      onClick={() => onRemoveTask(day.date, task.id)}
                      aria-label={`Remove ${task.label}`}
                      className="opacity-0 group-hover:opacity-100 focus:opacity-100 p-1 rounded text-[#8A877E] hover:text-rose-600 dark:hover:text-rose-400 transition-opacity cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-xs text-[#8A877E] dark:text-[#7D7B74]">
                No work items yet.
              </p>
            )}

            <form onSubmit={handleAddTaskSubmit} className="flex items-center gap-1.5 pt-1">
              <input
                type="text"
                value={newTaskLabel}
                onChange={(e) => setNewTaskLabel(e.target.value)}
                placeholder="+ Add work item..."
                className="flex-1 px-3 py-2 rounded-lg text-xs bg-[#FAF9F6] dark:bg-[#131519] border border-[#E6E5E0] dark:border-[#2A2D34] text-[#1C1B18] dark:text-[#F3F2EE] placeholder:text-[#A3A097] dark:placeholder:text-[#5F5D57] focus:outline-none focus:border-[#1C1B18] dark:focus:border-[#F3F2EE]"
              />
              <button
                type="submit"
                disabled={!newTaskLabel.trim()}
                aria-label="Add work item"
                className="h-8 w-8 inline-flex items-center justify-center rounded-lg bg-[#EFECE6] dark:bg-[#242730] text-[#1C1B18] dark:text-[#F3F2EE] hover:bg-[#E4E0D8] dark:hover:bg-[#2F333F] disabled:opacity-40 transition-colors cursor-pointer shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            </form>
          </section>

          {/* Section 4: Notes & Swap */}
          <section className="space-y-4 pt-4 border-t border-[#E6E5E0]/75 dark:border-[#2A2D34]/75">
            <div className="space-y-1.5">
              <label
                htmlFor="inspector-note"
                className="block text-[11px] font-semibold uppercase tracking-wider text-[#8A877E] dark:text-[#7D7B74]"
              >
                Notes
              </label>
              <textarea
                id="inspector-note"
                rows={3}
                value={day.note}
                onChange={(e) => onUpdateDay(day.date, { note: e.target.value })}
                placeholder="Weak topics, score targets, or reminders..."
                className="w-full px-3 py-2 rounded-lg text-xs bg-[#FAF9F6] dark:bg-[#131519] border border-[#E6E5E0] dark:border-[#2A2D34] text-[#1C1B18] dark:text-[#F3F2EE] placeholder:text-[#A3A097] dark:placeholder:text-[#5F5D57] focus:outline-none focus:border-[#1C1B18] dark:focus:border-[#F3F2EE] resize-none"
              />
            </div>

            {!isExam && swappableDates.length > 0 && (
              <div className="space-y-1.5">
                <label
                  htmlFor="inspector-swap-date"
                  className="block text-[11px] font-semibold uppercase tracking-wider text-[#8A877E] dark:text-[#7D7B74]"
                >
                  Swap With Another Date
                </label>
                <div className="flex items-center gap-2">
                  <select
                    id="inspector-swap-date"
                    value={swapTarget}
                    onChange={(e) => setSwapTarget(e.target.value)}
                    className="flex-1 px-3 py-2 rounded-lg text-xs bg-[#FAF9F6] dark:bg-[#131519] border border-[#E6E5E0] dark:border-[#2A2D34] text-[#1C1B18] dark:text-[#F3F2EE] focus:outline-none focus:border-[#1C1B18] dark:focus:border-[#F3F2EE]"
                  >
                    <option value="">Choose a date to swap...</option>
                    {swappableDates.map((d) => (
                      <option key={d} value={d}>
                        {WEEKDAY_NAMES[getDayOfWeek(d)]}, {formatShortDate(d)} ({d})
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={handleSwap}
                    disabled={!swapTarget}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium bg-[#EFECE6] dark:bg-[#242730] text-[#1C1B18] dark:text-[#F3F2EE] hover:bg-[#E4E0D8] dark:hover:bg-[#2F333F] disabled:opacity-40 transition-colors cursor-pointer shrink-0"
                  >
                    <ArrowLeftRight className="w-3.5 h-3.5" />
                    <span>Swap</span>
                  </button>
                </div>
              </div>
            )}
          </section>
        </div>
      </aside>
    </>
  );
};

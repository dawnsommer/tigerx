import React, { useEffect, useMemo, useState } from 'react';
import { Check, CheckCircle2, ChevronRight, Pin } from 'lucide-react';
import type {
  BroadcastMode,
  DayPlan,
  DayType,
  ISODate,
  PlannerState,
  SelfAssessment,
} from '../types/planner';
import { ACCENT_STYLES } from '../data/defaults';
import {
  enumerateDates,
  formatShortDate,
  getDayOfWeek,
  getTodayISO,
  groupDatesIntoWeeks,
} from '../engine/dates';

export interface BroadcastBoardProps {
  state: PlannerState;
  mode: BroadcastMode;
  selectedDate: ISODate | null;
  activeBrushId: string | null;
  spotlightFilter: string | null;
  onSelectDay: (date: ISODate) => void;
  onPaintDay: (date: ISODate, dayTypeId: string) => void;
  onSwapDays: (dateA: ISODate, dateB: ISODate) => void;
  onToggleTask: (date: ISODate, taskId: string) => void;
  onToggleDayComplete: (date: ISODate) => void;
}

const WEEKDAYS_MON_FIRST = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const WEEKDAYS_SUN_FIRST = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTH_ABBR = [
  'JAN',
  'FEB',
  'MAR',
  'APR',
  'MAY',
  'JUN',
  'JUL',
  'AUG',
  'SEP',
  'OCT',
  'NOV',
  'DEC',
];

function getMonthBadge(date: ISODate, isFirstInGrid: boolean): string | null {
  const parts = date.split('-').map(Number);
  const monthIdx = (parts[1] ?? 1) - 1;
  const dayNum = parts[2] ?? 1;
  if (isFirstInGrid || dayNum === 1) {
    return MONTH_ABBR[monthIdx] ?? null;
  }
  return null;
}

function formatCmsTag(day: DayPlan, dayType?: DayType): string | null {
  if (day.cmsLabel && day.cmsLabel.trim().length > 0) {
    return day.cmsLabel.trim();
  }
  if (day.cmsRange) {
    const [start, end] = day.cmsRange;
    const base = start === end ? `CMS #${start}` : `CMS #${start}–${end}`;
    if (
      day.cmsDone !== undefined &&
      dayType &&
      day.cmsDone < dayType.cmsCount
    ) {
      return `${base} (${day.cmsDone}/${dayType.cmsCount})`;
    }
    return base;
  }
  return null;
}

function formatSaTag(day: DayPlan, sa: SelfAssessment | undefined): string | null {
  if (!sa) return null;
  if (sa.durationDays === 1) {
    return `${sa.name} · 1d`;
  }
  return `${sa.name} · D${day.saPart ?? 1}`;
}

export const BroadcastBoard: React.FC<BroadcastBoardProps> = ({
  state,
  mode,
  selectedDate,
  activeBrushId,
  spotlightFilter,
  onSelectDay,
  onPaintDay,
  onSwapDays,
  onToggleTask,
  onToggleDayComplete,
}) => {
  const [isPainting, setIsPainting] = useState(false);
  const [dragSourceDate, setDragSourceDate] = useState<ISODate | null>(null);
  const [dragOverDate, setDragOverDate] = useState<ISODate | null>(null);

  const todayISO = getTodayISO();

  useEffect(() => {
    const stopPainting = () => setIsPainting(false);
    window.addEventListener('mouseup', stopPainting);
    return () => window.removeEventListener('mouseup', stopPainting);
  }, []);

  const dayTypeMap = useMemo(() => {
    const map = new Map<string, DayType>();
    for (const dt of state.dayTypes) {
      map.set(dt.id, dt);
    }
    return map;
  }, [state.dayTypes]);

  const saMap = useMemo(() => {
    const map = new Map<string, SelfAssessment>();
    for (const sa of state.selfAssessments) {
      map.set(sa.id, sa);
    }
    return map;
  }, [state.selfAssessments]);

  const allDates = useMemo(
    () => enumerateDates(state.config.startDate, state.config.examDate),
    [state.config.startDate, state.config.examDate],
  );

  const weeks = useMemo(() => groupDatesIntoWeeks(allDates), [allDates]);

  const shortExamLabel =
    state.config.examName.replace(/^USMLE\s+/i, '').trim() || 'Step 2 CK';

  const isDimmed = (day: DayPlan, dayType: DayType | undefined): boolean => {
    if (!spotlightFilter) return false;
    if (dayType?.role === 'exam') return false;
    if (spotlightFilter === 'cms') {
      return !(dayType && dayType.cmsCount > 0) && !day.cmsRange && !day.cmsLabel;
    }
    if (spotlightFilter === 'sa') {
      return !day.saId && dayType?.role !== 'sa';
    }
    return day.dayTypeId !== spotlightFilter;
  };

  const handleCellMouseDown = (e: React.MouseEvent, date: ISODate, isExam: boolean) => {
    if (!activeBrushId || isExam) return;
    if (e.button !== 0) return;
    e.preventDefault();
    setIsPainting(true);
    onPaintDay(date, activeBrushId);
  };

  const handleCellMouseEnter = (date: ISODate, isExam: boolean) => {
    if (!isPainting || !activeBrushId || isExam) return;
    onPaintDay(date, activeBrushId);
  };

  const handleCellClick = (date: ISODate, isExam: boolean) => {
    if (activeBrushId) {
      if (isExam) onSelectDay(date);
      return;
    }
    onSelectDay(date);
  };

  const handleDragStart = (e: React.DragEvent, date: ISODate, isExam: boolean) => {
    if (activeBrushId || isExam) {
      e.preventDefault();
      return;
    }
    setDragSourceDate(date);
    e.dataTransfer.setData('text/plain', date);
    e.dataTransfer.effectAllowed = 'move';
  };

  const handleDragOver = (e: React.DragEvent, date: ISODate, isExam: boolean) => {
    if (activeBrushId || isExam || !dragSourceDate || dragSourceDate === date) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    if (dragOverDate !== date) {
      setDragOverDate(date);
    }
  };

  const handleDrop = (e: React.DragEvent, targetDate: ISODate, isExam: boolean) => {
    if (activeBrushId || isExam) return;
    e.preventDefault();
    const source = dragSourceDate || e.dataTransfer.getData('text/plain');
    setDragSourceDate(null);
    setDragOverDate(null);
    if (source && source !== targetDate) {
      onSwapDays(source, targetDate);
    }
  };

  const handleDragEnd = () => {
    setDragSourceDate(null);
    setDragOverDate(null);
  };

  const getDayPlan = (date: ISODate): DayPlan =>
    state.days[date] ?? {
      date,
      dayTypeId: 'open',
      pinned: false,
      completed: false,
      tasks: [],
      note: '',
    };

  /* ──────────────────────────── MODE 1: WEEKS ──────────────────────────── */
  if (mode === 'weeks') {
    return (
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-5">
        <div className="overflow-x-auto md:overflow-x-visible pb-4">
          <div className="min-w-[760px] md:min-w-0">
            {/* Mon–Sun Column Header */}
            <div className="grid grid-cols-7 gap-2.5 py-2 -mt-2 mb-1 md:sticky md:top-14 z-10 bg-[#FAF9F6]/95 dark:bg-[#111214]/95 backdrop-blur-xs">
              {WEEKDAYS_MON_FIRST.map((dayName) => (
                <div
                  key={dayName}
                  className="px-2 text-[11px] font-medium uppercase tracking-wider text-[#8A877E] dark:text-[#7D7B74]"
                >
                  {dayName}
                </div>
              ))}
            </div>

            {/* Week Rows */}
            <div className="space-y-2.5">
              {weeks.map((week, weekIndex) => (
                <div key={weekIndex} className="grid grid-cols-7 gap-2.5">
                  {week.map((date, colIdx) => {
                    if (!date) {
                      return (
                        <div
                          key={`empty-${weekIndex}-${colIdx}`}
                          className="min-h-[92px] rounded-xl border border-dashed border-[#E6E5E0]/55 dark:border-[#2A2D34]/45"
                        />
                      );
                    }

                    const day = getDayPlan(date);
                    const dayType = dayTypeMap.get(day.dayTypeId);
                    const accent = ACCENT_STYLES[dayType?.color ?? 'stone'] ?? ACCENT_STYLES.stone;
                    const sa = day.saId ? saMap.get(day.saId) : undefined;
                    const isExam = dayType?.role === 'exam';
                    const isLeave = dayType?.role === 'leave';
                    const isSA = Boolean(sa) || dayType?.role === 'sa';
                    const isSkipped = Boolean(day.skipped) && !isExam;
                    const isToday = date === todayISO;
                    const isSettledPastCompleted =
                      date < todayISO && day.completed && !isExam && !isSkipped;
                    const isSelected = selectedDate === date;
                    const isDropTarget = dragOverDate === date && dragSourceDate !== date;
                    const dimmed = isDimmed(day, dayType);
                    const monthBadge = getMonthBadge(date, date === allDates[0]);
                    const saTag = formatSaTag(day, sa);
                    const cmsTag = formatCmsTag(day, dayType);

                    if (isExam) {
                      return (
                        <div
                          key={date}
                          role="button"
                          tabIndex={0}
                          onClick={() => handleCellClick(date, true)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              handleCellClick(date, true);
                            }
                          }}
                          className={`min-h-[92px] p-2.5 rounded-xl border transition-all duration-150 select-none flex flex-col justify-between cursor-pointer bg-[#1C1B18] dark:bg-[#F3F2EE] text-[#FAF9F6] dark:text-[#111214] border-[#1C1B18] dark:border-[#F3F2EE] ${
                            isSelected
                              ? 'ring-2 ring-offset-2 ring-[#1C1B18] dark:ring-[#F3F2EE] ring-offset-[#FAF9F6] dark:ring-offset-[#111214]'
                              : ''
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1">
                            <div className="flex items-center gap-1.5">
                              {monthBadge && (
                                <span className="text-[9px] font-semibold uppercase tracking-wider px-1 py-0.5 rounded bg-white/15 dark:bg-black/10">
                                  {monthBadge}
                                </span>
                              )}
                              <span className="text-xs font-medium tabular-nums opacity-85">
                                {formatShortDate(date)}
                              </span>
                            </div>
                            {day.completed && <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 dark:text-emerald-600" />}
                          </div>

                          <div className="my-1">
                            <div className="text-[11px] font-semibold uppercase tracking-widest opacity-70">
                              Exam Day
                            </div>
                            <div className="text-[13px] font-semibold tracking-tight truncate">
                              {shortExamLabel}
                            </div>
                          </div>
                        </div>
                      );
                    }

                    return (
                      <div
                        key={date}
                        role="button"
                        tabIndex={0}
                        draggable={!activeBrushId}
                        onMouseDown={(e) => handleCellMouseDown(e, date, false)}
                        onMouseEnter={() => handleCellMouseEnter(date, false)}
                        onClick={() => handleCellClick(date, false)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            handleCellClick(date, false);
                          }
                        }}
                        onDragStart={(e) => handleDragStart(e, date, false)}
                        onDragOver={(e) => handleDragOver(e, date, false)}
                        onDragLeave={() => {
                          if (dragOverDate === date) setDragOverDate(null);
                        }}
                        onDrop={(e) => handleDrop(e, date, false)}
                        onDragEnd={handleDragEnd}
                        className={`min-h-[92px] p-2.5 pl-3 rounded-xl border transition-all duration-150 relative overflow-hidden select-none flex flex-col justify-between ${
                          activeBrushId ? 'cursor-crosshair' : 'cursor-pointer'
                        } ${
                          isSkipped
                            ? 'bg-[#F7F6F2] dark:bg-[#15171B] border-[#E6E5E0]/85 dark:border-[#262930]'
                            : isLeave
                              ? 'leave-hatch bg-[#F5F3EE]/80 dark:bg-[#16181C] border-[#E6E5E0]/90 dark:border-[#262930]'
                              : isSA
                                ? `${accent.bg} ${accent.border}`
                                : 'bg-white dark:bg-[#181A1E] border-[#E6E5E0] dark:border-[#2A2D34] hover:border-[#CFCdc4] dark:hover:border-[#3B3F4A]'
                        } ${
                          isSelected
                            ? 'ring-2 ring-[#1C1B18] dark:ring-[#F3F2EE] border-transparent'
                            : ''
                        } ${
                          isDropTarget
                            ? 'ring-2 ring-indigo-500/75 dark:ring-indigo-400/75 scale-[1.01]'
                            : ''
                        } ${
                          dimmed
                            ? 'opacity-25'
                            : isSkipped
                              ? 'opacity-60'
                              : isSettledPastCompleted
                                ? 'opacity-80 hover:opacity-100'
                                : 'opacity-100'
                        }`}
                      >
                        {/* Left 3px Accent Bar */}
                        <span
                          aria-hidden="true"
                          className={`absolute left-0 top-0 bottom-0 w-[3px] ${
                            isSkipped ? 'bg-stone-300 dark:bg-stone-600' : accent.bar
                          }`}
                        />

                        {/* Top Row: Date + Indicators */}
                        <div className="flex items-center justify-between gap-1">
                          <div className="flex items-center gap-1.5 min-w-0">
                            {monthBadge && (
                              <span className="text-[9px] font-semibold uppercase tracking-wider px-1 py-0.5 rounded bg-[#EFECE6] dark:bg-[#242730] text-[#6B6860] dark:text-[#A3A199] shrink-0">
                                {monthBadge}
                              </span>
                            )}
                            <span
                              className={`text-xs font-medium tabular-nums truncate ${
                                isLeave
                                  ? 'text-[#8A857E] dark:text-[#7F7C75]'
                                  : 'text-[#4C4A43] dark:text-[#B8B6AE]'
                              }`}
                            >
                              {formatShortDate(date)}
                            </span>
                            {isToday && (
                              <span
                                title="Today"
                                className="w-1.5 h-1.5 rounded-full bg-[#1C1B18] dark:bg-[#F3F2EE] shrink-0"
                              />
                            )}
                          </div>

                          <div className="flex items-center gap-1 shrink-0">
                            {day.pinned && (
                              <Pin
                                className="w-3 h-3 text-[#8A877E] dark:text-[#8E8C84]"
                                aria-label="Pinned"
                              />
                            )}
                            {day.completed && (
                              <CheckCircle2
                                className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400"
                                aria-label="Completed"
                              />
                            )}
                          </div>
                        </div>

                        {/* Middle: Day Type Label */}
                        <div
                          className={`text-[13px] font-medium leading-snug truncate my-1 ${
                            isSkipped
                              ? 'line-through text-[#8A857E] dark:text-[#7F7C75]'
                              : isLeave
                                ? 'text-[#8A857E] dark:text-[#7F7C75]'
                                : 'text-[#1C1B18] dark:text-[#F3F2EE]'
                          }`}
                        >
                          {dayType?.shortName ?? 'Open'}
                        </div>

                        {/* Bottom: High-Signal Tag */}
                        <div className="min-h-[20px] flex items-center">
                          {isSkipped ? (
                            <span className="text-[11px] text-[#8A877E] dark:text-[#7D7B74]">
                              Skipped
                            </span>
                          ) : saTag ? (
                            <span
                              className={`inline-flex items-center max-w-full truncate px-1.5 py-0.5 rounded-md text-[11px] font-medium ${accent.badgeBg} ${accent.text}`}
                            >
                              {saTag}
                            </span>
                          ) : dayType?.role === 'sa' ? (
                            <span className="text-[11px] italic text-[#8A877E] dark:text-[#84827A] truncate">
                              Click to assign SA
                            </span>
                          ) : cmsTag ? (
                            <span className="font-mono text-[11px] tabular-nums text-[#5C5A52] dark:text-[#A3A199] truncate">
                              {cmsTag}
                            </span>
                          ) : dayType?.role === 'amboss' ? (
                            <span className="text-[11px] text-[#8A877E] dark:text-[#84827A] tabular-nums">
                              100 Qs
                            </span>
                          ) : isLeave ? (
                            <span className="text-[11px] text-[#9A948D] dark:text-[#6E6C66]">
                              Rest
                            </span>
                          ) : day.note.trim().length > 0 ? (
                            <span className="text-[11px] text-[#8A877E] dark:text-[#7D7B74] truncate">
                              {day.note.trim()}
                            </span>
                          ) : null}
                        </div>
                      </div>
                    );
                  })}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    );
  }

  /* ──────────────────────────── MODE 2: WALL ──────────────────────────── */
  if (mode === 'wall') {
    return (
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-5">
        <div className="grid grid-cols-3 sm:grid-cols-5 md:grid-cols-7 lg:grid-cols-9 xl:grid-cols-10 gap-2">
          {allDates.map((date, idx) => {
            const day = getDayPlan(date);
            const dayType = dayTypeMap.get(day.dayTypeId);
            const accent = ACCENT_STYLES[dayType?.color ?? 'stone'] ?? ACCENT_STYLES.stone;
            const sa = day.saId ? saMap.get(day.saId) : undefined;
            const isExam = dayType?.role === 'exam';
            const isLeave = dayType?.role === 'leave';
            const isSA = Boolean(sa) || dayType?.role === 'sa';
            const isSkipped = Boolean(day.skipped) && !isExam;
            const isToday = date === todayISO;
            const isSettledPastCompleted =
              date < todayISO && day.completed && !isExam && !isSkipped;
            const isSelected = selectedDate === date;
            const isDropTarget = dragOverDate === date && dragSourceDate !== date;
            const dimmed = isDimmed(day, dayType);
            const monthBadge = getMonthBadge(date, idx === 0);
            const saTag = formatSaTag(day, sa);
            const cmsTag = formatCmsTag(day, dayType);

            if (isExam) {
              return (
                <div
                  key={date}
                  role="button"
                  tabIndex={0}
                  onClick={() => handleCellClick(date, true)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      handleCellClick(date, true);
                    }
                  }}
                  className={`min-h-[66px] p-2 rounded-lg border select-none flex flex-col justify-between cursor-pointer bg-[#1C1B18] dark:bg-[#F3F2EE] text-[#FAF9F6] dark:text-[#111214] border-[#1C1B18] dark:border-[#F3F2EE] ${
                    isSelected
                      ? 'ring-2 ring-offset-1 ring-[#1C1B18] dark:ring-[#F3F2EE]'
                      : ''
                  }`}
                >
                  <span className="text-[10px] font-medium tabular-nums opacity-80">
                    {formatShortDate(date)}
                  </span>
                  <div className="text-[11px] font-semibold tracking-tight leading-tight">
                    EXAM DAY
                  </div>
                </div>
              );
            }

            return (
              <div
                key={date}
                role="button"
                tabIndex={0}
                draggable={!activeBrushId}
                onMouseDown={(e) => handleCellMouseDown(e, date, false)}
                onMouseEnter={() => handleCellMouseEnter(date, false)}
                onClick={() => handleCellClick(date, false)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    handleCellClick(date, false);
                  }
                }}
                onDragStart={(e) => handleDragStart(e, date, false)}
                onDragOver={(e) => handleDragOver(e, date, false)}
                onDragLeave={() => {
                  if (dragOverDate === date) setDragOverDate(null);
                }}
                onDrop={(e) => handleDrop(e, date, false)}
                onDragEnd={handleDragEnd}
                className={`min-h-[66px] p-2 pl-2.5 rounded-lg border transition-all duration-150 relative overflow-hidden select-none flex flex-col justify-between ${
                  activeBrushId ? 'cursor-crosshair' : 'cursor-pointer'
                } ${
                  isSkipped
                    ? 'bg-[#F7F6F2] dark:bg-[#15171B] border-[#E6E5E0]/85 dark:border-[#262930]'
                    : isLeave
                      ? 'leave-hatch bg-[#F5F3EE]/80 dark:bg-[#16181C] border-[#E6E5E0]/90 dark:border-[#262930]'
                      : isSA
                        ? `${accent.bg} ${accent.border}`
                        : 'bg-white dark:bg-[#181A1E] border-[#E6E5E0] dark:border-[#2A2D34] hover:border-[#CFCdc4] dark:hover:border-[#3B3F4A]'
                } ${
                  isSelected
                    ? 'ring-2 ring-[#1C1B18] dark:ring-[#F3F2EE] border-transparent'
                    : ''
                } ${
                  isDropTarget
                    ? 'ring-2 ring-indigo-500/75 dark:ring-indigo-400/75'
                    : ''
                } ${
                  dimmed
                    ? 'opacity-20'
                    : isSkipped
                      ? 'opacity-60'
                      : isSettledPastCompleted
                        ? 'opacity-80 hover:opacity-100'
                        : 'opacity-100'
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`absolute left-0 top-0 bottom-0 w-[3px] ${
                    isSkipped ? 'bg-stone-300 dark:bg-stone-600' : accent.bar
                  }`}
                />

                <div className="flex items-center justify-between gap-1">
                  <span className="text-[10px] font-medium tabular-nums text-[#6B6860] dark:text-[#9A9890] truncate">
                    {monthBadge && idx !== 0 ? `${monthBadge} 1` : formatShortDate(date)}
                  </span>
                  <div className="flex items-center gap-0.5 shrink-0">
                    {isToday && (
                      <span className="w-1.5 h-1.5 rounded-full bg-[#1C1B18] dark:bg-[#F3F2EE]" />
                    )}
                    {day.completed && (
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                    )}
                  </div>
                </div>

                <div
                  className={`text-[11px] font-medium leading-tight truncate ${
                    isSkipped
                      ? 'line-through text-[#8A857E] dark:text-[#7F7C75]'
                      : isLeave
                        ? 'text-[#8A857E] dark:text-[#7F7C75]'
                        : 'text-[#1C1B18] dark:text-[#F3F2EE]'
                  }`}
                >
                  {dayType?.shortName ?? 'Open'}
                </div>

                <div className="min-h-[14px] flex items-center">
                  {isSkipped ? (
                    <span className="text-[10px] text-[#8A877E] dark:text-[#7D7B74]">
                      Skipped
                    </span>
                  ) : saTag ? (
                    <span
                      className={`text-[10px] font-medium truncate px-1 rounded ${accent.badgeBg} ${accent.text}`}
                    >
                      {saTag.replace(' · ', ' ')}
                    </span>
                  ) : dayType?.role === 'sa' ? (
                    <span className="text-[10px] italic text-[#8A877E] dark:text-[#84827A] truncate">
                      Assign SA
                    </span>
                  ) : cmsTag ? (
                    <span className="font-mono text-[10px] tabular-nums text-[#5C5A52] dark:text-[#A3A199] truncate">
                      {cmsTag}
                    </span>
                  ) : dayType?.role === 'amboss' ? (
                    <span className="text-[10px] text-[#8A877E] dark:text-[#84827A]">100 Qs</span>
                  ) : null}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  /* ──────────────────────────── MODE 3: AGENDA ──────────────────────────── */
  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 py-6 space-y-6">
      {weeks.map((week, weekIdx) => {
        const validDates = week.filter((d): d is ISODate => d !== null);
        if (validDates.length === 0) return null;
        const firstDate = validDates[0];
        const lastDate = validDates[validDates.length - 1];

        return (
          <div key={weekIdx} className="space-y-2">
            <div className="flex items-center justify-between px-1">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-[#6B6860] dark:text-[#9A9890]">
                Week {weekIdx + 1} · {formatShortDate(firstDate)}
                {firstDate !== lastDate ? ` – ${formatShortDate(lastDate)}` : ''}
              </h2>
              <span className="text-[11px] tabular-nums text-[#8A877E] dark:text-[#7D7B74]">
                {validDates.length} {validDates.length === 1 ? 'day' : 'days'}
              </span>
            </div>

            <div className="bg-white dark:bg-[#181A1E] border border-[#E6E5E0] dark:border-[#2A2D34] rounded-xl divide-y divide-[#E6E5E0]/75 dark:divide-[#2A2D34]/75 overflow-hidden">
              {validDates.map((date) => {
                const day = getDayPlan(date);
                const dayType = dayTypeMap.get(day.dayTypeId);
                const accent = ACCENT_STYLES[dayType?.color ?? 'stone'] ?? ACCENT_STYLES.stone;
                const sa = day.saId ? saMap.get(day.saId) : undefined;
                const isExam = dayType?.role === 'exam';
                const isLeave = dayType?.role === 'leave';
                const isSkipped = Boolean(day.skipped) && !isExam;
                const isToday = date === todayISO;
                const isSettledPastCompleted =
                  date < todayISO && day.completed && !isExam && !isSkipped;
                const isSelected = selectedDate === date;
                const dimmed = isDimmed(day, dayType);
                const saTag = formatSaTag(day, sa);
                const cmsTag = formatCmsTag(day, dayType);
                const weekdayLabel = WEEKDAYS_SUN_FIRST[getDayOfWeek(date)] ?? '';

                return (
                  <div
                    key={date}
                    onClick={() => {
                      if (activeBrushId && !isExam) {
                        onPaintDay(date, activeBrushId);
                      }
                    }}
                    className={`px-4 py-3 flex flex-col sm:flex-row sm:items-center gap-3 transition-all relative ${
                      activeBrushId && !isExam ? 'cursor-crosshair' : ''
                    } ${
                      isSkipped
                        ? 'bg-[#F7F6F2]/80 dark:bg-[#15171B]'
                        : isLeave
                          ? 'leave-hatch bg-[#FAF9F6]/60 dark:bg-[#15171B]'
                          : ''
                    } ${
                      isSelected ? 'bg-[#F5F4EF] dark:bg-[#20232B]' : ''
                    } ${
                      dimmed
                        ? 'opacity-25'
                        : isSkipped
                          ? 'opacity-60'
                          : isSettledPastCompleted
                            ? 'opacity-80 hover:opacity-100'
                            : 'opacity-100'
                    }`}
                  >
                    <span
                      aria-hidden="true"
                      className={`absolute left-0 top-0 bottom-0 w-[3px] ${
                        isSkipped ? 'bg-stone-300 dark:bg-stone-600' : accent.bar
                      }`}
                    />

                    {/* Date & Completion */}
                    <div className="flex items-center gap-2.5 sm:w-32 shrink-0">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onToggleDayComplete(date);
                        }}
                        aria-label={`Mark ${formatShortDate(date)} complete`}
                        className={`w-4 h-4 rounded-full border flex items-center justify-center transition-colors cursor-pointer shrink-0 ${
                          day.completed
                            ? 'bg-emerald-600 border-emerald-600 text-white'
                            : 'border-[#CFCdc4] dark:border-[#434752] hover:border-[#1C1B18] dark:hover:border-[#F3F2EE]'
                        }`}
                      >
                        {day.completed && <Check className="w-2.5 h-2.5 stroke-[3]" />}
                      </button>

                      <div className="flex items-baseline gap-1.5 min-w-0">
                        <span className="text-[11px] uppercase text-[#8A877E] dark:text-[#7D7B74] w-7">
                          {weekdayLabel}
                        </span>
                        <span className="text-xs font-medium tabular-nums text-[#1C1B18] dark:text-[#F3F2EE]">
                          {formatShortDate(date)}
                        </span>
                        {isToday && (
                          <span
                            title="Today"
                            className="w-1.5 h-1.5 rounded-full bg-[#1C1B18] dark:bg-[#F3F2EE]"
                          />
                        )}
                      </div>
                    </div>

                    {/* Day Type + High-Signal Tag */}
                    <div className="flex items-center gap-2 sm:w-56 shrink-0 flex-wrap">
                      <span
                        className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-xs font-medium border ${
                          isExam
                            ? 'bg-[#1C1B18] dark:bg-[#F3F2EE] text-[#FAF9F6] dark:text-[#111214] border-transparent'
                            : isSkipped
                              ? 'bg-[#F3F2EE] dark:bg-[#1E2026] border-[#E6E5E0] dark:border-[#2E3139] text-[#8A857E] dark:text-[#7F7C75] line-through'
                              : `${accent.bg} ${accent.border} ${accent.text}`
                        }`}
                      >
                        {!isExam && (
                          <span
                            className={`w-1.5 h-1.5 rounded-full ${
                              isSkipped ? 'bg-stone-400 dark:bg-stone-500' : accent.dot
                            }`}
                          />
                        )}
                        {dayType?.shortName ?? 'Open'}
                      </span>

                      {isSkipped && (
                        <span className="px-1.5 py-0.5 rounded text-[11px] font-medium bg-[#EFECE6] dark:bg-[#242730] text-[#7A776E] dark:text-[#8E8C84]">
                          Skipped
                        </span>
                      )}

                      {!isSkipped && saTag && (
                        <span
                          className={`px-1.5 py-0.5 rounded text-[11px] font-medium ${accent.badgeBg} ${accent.text}`}
                        >
                          {saTag}
                        </span>
                      )}

                      {!isSkipped && !saTag && cmsTag && (
                        <span className="font-mono text-[11px] tabular-nums text-[#5C5A52] dark:text-[#A3A199]">
                          {cmsTag}
                        </span>
                      )}

                      {day.pinned && !isExam && (
                        <Pin className="w-3 h-3 text-[#8A877E] dark:text-[#8E8C84]" />
                      )}
                    </div>

                    {/* Inline Task Checkboxes */}
                    <div className="flex-1 flex flex-wrap items-center gap-x-4 gap-y-1.5 min-w-0">
                      {day.tasks.map((task) => (
                        <label
                          key={task.id}
                          onClick={(e) => e.stopPropagation()}
                          className="inline-flex items-center gap-1.5 text-xs cursor-pointer select-none"
                        >
                          <input
                            type="checkbox"
                            checked={task.done}
                            onChange={() => onToggleTask(date, task.id)}
                            className="w-3.5 h-3.5 rounded border-[#CFCdc4] dark:border-[#434752] accent-[#1C1B18] dark:accent-[#F3F2EE] cursor-pointer"
                          />
                          <span
                            className={
                              task.done
                                ? 'line-through text-[#9A978F] dark:text-[#6E6C66]'
                                : isSkipped
                                  ? 'text-[#9A978F] dark:text-[#6E6C66]'
                                  : 'text-[#3D3B35] dark:text-[#D5D3CB]'
                            }
                          >
                            {task.label}
                          </span>
                        </label>
                      ))}
                      {day.note.trim() && (
                        <span className="text-[11px] italic text-[#8A877E] dark:text-[#7D7B74] truncate max-w-[220px]">
                          “{day.note.trim()}”
                        </span>
                      )}
                    </div>

                    {/* Inspect Button */}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onSelectDay(date);
                      }}
                      className="self-end sm:self-center inline-flex items-center gap-0.5 px-2 py-1 rounded-md text-xs text-[#6B6860] dark:text-[#9A9890] hover:text-[#1C1B18] dark:hover:text-[#F3F2EE] hover:bg-[#EFECE6] dark:hover:bg-[#252830] transition-colors cursor-pointer shrink-0"
                    >
                      <span>Inspect</span>
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
};

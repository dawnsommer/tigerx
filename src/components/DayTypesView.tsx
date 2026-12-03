import React, { useState } from 'react';
import {
  Plus,
  Trash2,
  Paintbrush,
  X,
  Check,
  Calendar,
} from 'lucide-react';
import type { AccentColor, DayType, DayTypeRole, WorkItemTemplate } from '../types/planner';
import { ACCENT_ORDER, ACCENT_STYLES } from '../data/defaults';

export interface DayTypesViewProps {
  dayTypes: DayType[];
  onAddDayType: (dayType: Omit<DayType, 'id'>) => string;
  onUpdateDayType: (id: string, patch: Partial<DayType>) => void;
  onDeleteDayType: (id: string) => void;
  onGoToBroadcastWithBrush: (dayTypeId: string) => void;
}

const ROLE_LABELS: Record<DayTypeRole, string> = {
  cms: 'CMS Day',
  amboss: 'AMBOSS',
  sa: 'Self Assessment',
  leave: 'Leave',
  exam: 'Exam Day',
  custom: 'Custom',
};

const EDITABLE_ROLES: DayTypeRole[] = ['cms', 'amboss', 'custom'];

function makeTaskId(): string {
  return `task-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

export const DayTypesView: React.FC<DayTypesViewProps> = ({
  dayTypes,
  onAddDayType,
  onUpdateDayType,
  onDeleteDayType,
  onGoToBroadcastWithBrush,
}) => {
  const [isCreating, setIsCreating] = useState(false);
  const [newName, setNewName] = useState('');
  const [newShortName, setNewShortName] = useState('');
  const [newColor, setNewColor] = useState<AccentColor>('teal');
  const [newRole, setNewRole] = useState<DayTypeRole>('custom');
  const [newCmsCount, setNewCmsCount] = useState<number>(0);
  const [newTaskInput, setNewTaskInput] = useState('');
  const [newTasks, setNewTasks] = useState<WorkItemTemplate[]>([]);

  // Per-card draft input for adding a new work item
  const [cardTaskInputs, setCardTaskInputs] = useState<Record<string, string>>({});

  const examDayType = dayTypes.find((dt) => dt.role === 'exam');
  const visibleDayTypes = dayTypes.filter((dt) => dt.role !== 'exam');

  const resetCreator = () => {
    setNewName('');
    setNewShortName('');
    setNewColor('teal');
    setNewRole('custom');
    setNewCmsCount(0);
    setNewTaskInput('');
    setNewTasks([]);
    setIsCreating(false);
  };

  const handleAddCreatorTask = () => {
    const trimmed = newTaskInput.trim();
    if (!trimmed) return;
    setNewTasks((prev) => [...prev, { id: makeTaskId(), label: trimmed }]);
    setNewTaskInput('');
  };

  const handleCreateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = newName.trim();
    if (!trimmedName) return;

    const pendingTask = newTaskInput.trim();
    const finalTasks = pendingTask
      ? [...newTasks, { id: makeTaskId(), label: pendingTask }]
      : newTasks;

    const short =
      newShortName.trim() ||
      (trimmedName.length <= 12 ? trimmedName : trimmedName.slice(0, 12).trim());

    onAddDayType({
      name: trimmedName,
      shortName: short,
      color: newColor,
      role: newRole,
      cmsCount: newRole === 'cms' || newRole === 'custom' ? newCmsCount : 0,
      tasks: finalTasks,
    });
    resetCreator();
  };

  const handleAddTaskToDayType = (dt: DayType) => {
    const draft = (cardTaskInputs[dt.id] || '').trim();
    if (!draft) return;
    const nextTasks: WorkItemTemplate[] = [
      ...dt.tasks,
      { id: makeTaskId(), label: draft },
    ];
    onUpdateDayType(dt.id, { tasks: nextTasks });
    setCardTaskInputs((prev) => ({ ...prev, [dt.id]: '' }));
  };

  const handleUpdateTaskLabel = (dt: DayType, taskId: string, label: string) => {
    const nextTasks = dt.tasks.map((t) => (t.id === taskId ? { ...t, label } : t));
    onUpdateDayType(dt.id, { tasks: nextTasks });
  };

  const handleRemoveTask = (dt: DayType, taskId: string) => {
    const nextTasks = dt.tasks.filter((t) => t.id !== taskId);
    onUpdateDayType(dt.id, { tasks: nextTasks });
  };

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      {/* Top intro bar */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-[#1C1B18] dark:text-[#F3F2EE]">
            Day Types
          </h1>
          <p className="mt-1 text-sm text-[#6B6962] dark:text-[#9A9CA3]">
            Design your reusable day templates and the work attached to each.
          </p>
        </div>

        {!isCreating && (
          <button
            type="button"
            onClick={() => setIsCreating(true)}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl text-sm font-medium bg-[#1C1B18] text-[#FAF9F6] hover:bg-[#32312C] dark:bg-[#F3F2EE] dark:text-[#111214] dark:hover:bg-[#E2E0D8] transition-colors cursor-pointer shrink-0"
          >
            <Plus className="w-4 h-4" />
            New Day Type
          </button>
        )}
      </div>

      {/* Inline Creation Card */}
      {isCreating && (
        <form
          onSubmit={handleCreateSubmit}
          className="bg-white dark:bg-[#181A1E] border border-[#E6E5E0] dark:border-[#2A2D34] rounded-2xl overflow-hidden shadow-xs"
        >
          <div className={`h-1 w-full ${ACCENT_STYLES[newColor].bar}`} />
          <div className="p-5 space-y-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-[#6B6962] dark:text-[#9A9CA3]">
                Create Custom Day Type
              </span>
              <button
                type="button"
                onClick={resetCreator}
                className="p-1 rounded-lg text-[#6B6962] hover:text-[#1C1B18] dark:text-[#9A9CA3] dark:hover:text-[#F3F2EE] hover:bg-[#F3F2EE] dark:hover:bg-[#23262D] transition-colors cursor-pointer"
                aria-label="Cancel creating day type"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-[#6B6962] dark:text-[#9A9CA3] mb-1">
                  Template Name
                </label>
                <input
                  type="text"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="e.g. 2 CMS + Ethics"
                  autoFocus
                  required
                  className="w-full px-3 py-2 text-sm rounded-xl bg-[#FAF9F6] dark:bg-[#111214] border border-[#E6E5E0] dark:border-[#2A2D34] text-[#1C1B18] dark:text-[#F3F2EE] placeholder:text-[#9C9A92] focus:outline-none focus:ring-2 focus:ring-[#1C1B18]/15 dark:focus:ring-[#F3F2EE]/20"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#6B6962] dark:text-[#9A9CA3] mb-1">
                  Short Label
                </label>
                <input
                  type="text"
                  value={newShortName}
                  onChange={(e) => setNewShortName(e.target.value)}
                  placeholder="e.g. CMS+Eth"
                  maxLength={14}
                  className="w-full px-3 py-2 text-sm rounded-xl bg-[#FAF9F6] dark:bg-[#111214] border border-[#E6E5E0] dark:border-[#2A2D34] text-[#1C1B18] dark:text-[#F3F2EE] placeholder:text-[#9C9A92] focus:outline-none focus:ring-2 focus:ring-[#1C1B18]/15 dark:focus:ring-[#F3F2EE]/20"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-5">
              {/* Accent color dots */}
              <div>
                <span className="block text-xs font-medium text-[#6B6962] dark:text-[#9A9CA3] mb-1.5">
                  Color
                </span>
                <div className="flex items-center gap-2">
                  {ACCENT_ORDER.map((c) => {
                    const selected = newColor === c;
                    return (
                      <button
                        key={c}
                        type="button"
                        onClick={() => setNewColor(c)}
                        title={ACCENT_STYLES[c].label}
                        className={`w-5 h-5 rounded-full transition-transform cursor-pointer ${ACCENT_STYLES[c].dot} ${
                          selected
                            ? 'ring-2 ring-offset-2 ring-[#1C1B18] dark:ring-[#F3F2EE] dark:ring-offset-[#181A1E] scale-110'
                            : 'opacity-70 hover:opacity-100'
                        }`}
                      />
                    );
                  })}
                </div>
              </div>

              {/* Role */}
              <div>
                <span className="block text-xs font-medium text-[#6B6962] dark:text-[#9A9CA3] mb-1.5">
                  Category
                </span>
                <div className="inline-flex rounded-xl bg-[#FAF9F6] dark:bg-[#111214] p-0.5 border border-[#E6E5E0] dark:border-[#2A2D34]">
                  {EDITABLE_ROLES.map((r) => (
                    <button
                      key={r}
                      type="button"
                      onClick={() => {
                        setNewRole(r);
                        if (r === 'cms' && newCmsCount === 0) setNewCmsCount(2);
                        if (r === 'amboss') setNewCmsCount(0);
                      }}
                      className={`px-2.5 py-1 text-xs font-medium rounded-lg transition-colors cursor-pointer ${
                        newRole === r
                          ? 'bg-white dark:bg-[#23262D] text-[#1C1B18] dark:text-[#F3F2EE] shadow-2xs'
                          : 'text-[#6B6962] dark:text-[#9A9CA3] hover:text-[#1C1B18] dark:hover:text-[#F3F2EE]'
                      }`}
                    >
                      {ROLE_LABELS[r]}
                    </button>
                  ))}
                </div>
              </div>

              {/* CMS Forms count */}
              {(newRole === 'cms' || newRole === 'custom') && (
                <div>
                  <span className="block text-xs font-medium text-[#6B6962] dark:text-[#9A9CA3] mb-1.5">
                    CMS Forms / Day
                  </span>
                  <div className="inline-flex rounded-xl bg-[#FAF9F6] dark:bg-[#111214] p-0.5 border border-[#E6E5E0] dark:border-[#2A2D34] tabular-nums">
                    {[0, 1, 2, 3].map((n) => (
                      <button
                        key={n}
                        type="button"
                        onClick={() => setNewCmsCount(n)}
                        className={`w-7 py-1 text-xs font-medium rounded-lg transition-colors cursor-pointer ${
                          newCmsCount === n
                            ? 'bg-white dark:bg-[#23262D] text-[#1C1B18] dark:text-[#F3F2EE] shadow-2xs'
                            : 'text-[#6B6962] dark:text-[#9A9CA3] hover:text-[#1C1B18] dark:hover:text-[#F3F2EE]'
                        }`}
                      >
                        {n}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Attached work items for new day type */}
            <div>
              <span className="block text-xs font-medium text-[#6B6962] dark:text-[#9A9CA3] mb-1.5">
                Attached Work Items
              </span>
              {newTasks.length > 0 && (
                <ul className="space-y-1.5 mb-2">
                  {newTasks.map((t) => (
                    <li
                      key={t.id}
                      className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-lg bg-[#FAF9F6] dark:bg-[#111214] border border-[#E6E5E0] dark:border-[#2A2D34] text-sm text-[#1C1B18] dark:text-[#F3F2EE]"
                    >
                      <span>{t.label}</span>
                      <button
                        type="button"
                        onClick={() =>
                          setNewTasks((prev) => prev.filter((item) => item.id !== t.id))
                        }
                        className="text-[#9C9A92] hover:text-rose-600 dark:hover:text-rose-400 cursor-pointer"
                        aria-label="Remove task"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={newTaskInput}
                  onChange={(e) => setNewTaskInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddCreatorTask();
                    }
                  }}
                  placeholder="Add a task (e.g. 2 CMS Forms, Ethics Review)..."
                  className="flex-1 px-3 py-1.5 text-sm rounded-xl bg-[#FAF9F6] dark:bg-[#111214] border border-[#E6E5E0] dark:border-[#2A2D34] text-[#1C1B18] dark:text-[#F3F2EE] placeholder:text-[#9C9A92] focus:outline-none focus:ring-2 focus:ring-[#1C1B18]/15 dark:focus:ring-[#F3F2EE]/20"
                />
                <button
                  type="button"
                  onClick={handleAddCreatorTask}
                  className="px-3 py-1.5 text-xs font-medium rounded-xl border border-[#E6E5E0] dark:border-[#2A2D34] text-[#4A4842] dark:text-[#C4C6CC] hover:bg-[#F3F2EE] dark:hover:bg-[#23262D] transition-colors cursor-pointer"
                >
                  Add
                </button>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#E6E5E0] dark:border-[#2A2D34]">
              <button
                type="button"
                onClick={resetCreator}
                className="px-3.5 py-1.5 rounded-xl text-sm text-[#6B6962] dark:text-[#9A9CA3] hover:bg-[#F3F2EE] dark:hover:bg-[#23262D] transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={!newName.trim()}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-xl text-sm font-medium bg-[#1C1B18] text-[#FAF9F6] hover:bg-[#32312C] disabled:opacity-40 dark:bg-[#F3F2EE] dark:text-[#111214] dark:hover:bg-[#E2E0D8] transition-colors cursor-pointer"
              >
                <Check className="w-4 h-4" />
                Create Day Type
              </button>
            </div>
          </div>
        </form>
      )}

      {/* 2-Column Responsive Grid of Day Type Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {visibleDayTypes.map((dt) => {
          const style = ACCENT_STYLES[dt.color];
          const showCmsStepper = dt.role === 'cms' || dt.role === 'custom';
          const canDelete = !dt.builtIn;
          const draftTask = cardTaskInputs[dt.id] ?? '';

          return (
            <div
              key={dt.id}
              className="group bg-white dark:bg-[#181A1E] border border-[#E6E5E0] dark:border-[#2A2D34] rounded-2xl overflow-hidden flex flex-col transition-shadow hover:shadow-xs"
            >
              {/* Top Accent Bar */}
              <div className={`h-1.5 w-full ${style.bar}`} />

              <div className="p-5 flex-1 flex flex-col gap-4">
                {/* Header: Name + Short Name + Role Pill */}
                <div className="space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex-1 min-w-0">
                      <input
                        type="text"
                        value={dt.name}
                        onChange={(e) =>
                          onUpdateDayType(dt.id, { name: e.target.value })
                        }
                        aria-label="Day type name"
                        className="w-full text-base font-semibold text-[#1C1B18] dark:text-[#F3F2EE] bg-transparent border border-transparent hover:border-[#E6E5E0] dark:hover:border-[#2A2D34] focus:border-[#1C1B18]/30 dark:focus:border-[#F3F2EE]/30 focus:bg-[#FAF9F6] dark:focus:bg-[#111214] rounded-lg px-1.5 py-0.5 -ml-1.5 focus:outline-none transition-colors"
                      />
                    </div>
                    <span
                      className={`shrink-0 inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium ${style.badgeBg} ${style.text}`}
                    >
                      {ROLE_LABELS[dt.role]}
                    </span>
                  </div>

                  {/* Short name + Color Swatches */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <span className="text-[11px] text-[#9C9A92] dark:text-[#787A82]">
                        Short:
                      </span>
                      <input
                        type="text"
                        value={dt.shortName}
                        maxLength={14}
                        onChange={(e) =>
                          onUpdateDayType(dt.id, { shortName: e.target.value })
                        }
                        aria-label="Short label"
                        className="w-36 text-xs font-mono text-[#4A4842] dark:text-[#C4C6CC] bg-[#FAF9F6] dark:bg-[#111214] border border-[#E6E5E0] dark:border-[#2A2D34] rounded-md px-2 py-0.5 focus:outline-none focus:ring-1 focus:ring-[#1C1B18]/20 dark:focus:ring-[#F3F2EE]/20"
                      />
                    </div>

                    {/* 8 Curated Accent Color Dots */}
                    <div className="flex items-center gap-1.5" role="group" aria-label="Color swatch">
                      {ACCENT_ORDER.map((c) => {
                        const isActive = dt.color === c;
                        return (
                          <button
                            key={c}
                            type="button"
                            onClick={() => onUpdateDayType(dt.id, { color: c })}
                            title={ACCENT_STYLES[c].label}
                            aria-label={`Set color to ${ACCENT_STYLES[c].label}`}
                            className={`w-4 h-4 rounded-full transition-transform cursor-pointer ${ACCENT_STYLES[c].dot} ${
                              isActive
                                ? 'ring-2 ring-offset-1 ring-[#1C1B18] dark:ring-[#F3F2EE] dark:ring-offset-[#181A1E] scale-110'
                                : 'opacity-55 hover:opacity-100'
                            }`}
                          />
                        );
                      })}
                    </div>
                  </div>
                </div>

                {/* CMS Forms per Day Stepper */}
                {showCmsStepper && (
                  <div className="flex items-center justify-between gap-2 py-2 px-3 rounded-xl bg-[#FAF9F6] dark:bg-[#111214] border border-[#E6E5E0]/70 dark:border-[#2A2D34]/70">
                    <span className="text-xs font-medium text-[#4A4842] dark:text-[#C4C6CC]">
                      CMS forms / day
                    </span>
                    <div className="inline-flex rounded-lg bg-white dark:bg-[#181A1E] p-0.5 border border-[#E6E5E0] dark:border-[#2A2D34] tabular-nums">
                      {[0, 1, 2, 3].map((count) => {
                        const active = dt.cmsCount === count;
                        return (
                          <button
                            key={count}
                            type="button"
                            onClick={() =>
                              onUpdateDayType(dt.id, {
                                cmsCount: count,
                                ...(count > 0 && dt.role === 'custom'
                                  ? {}
                                  : {}),
                              })
                            }
                            className={`w-7 py-0.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                              active
                                ? 'bg-[#1C1B18] text-[#FAF9F6] dark:bg-[#F3F2EE] dark:text-[#111214]'
                                : 'text-[#6B6962] dark:text-[#9A9CA3] hover:text-[#1C1B18] dark:hover:text-[#F3F2EE]'
                            }`}
                          >
                            {count}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Attached Work Items */}
                <div className="flex-1 space-y-2">
                  <div className="text-[11px] font-medium uppercase tracking-wider text-[#9C9A92] dark:text-[#787A82]">
                    Attached Work
                  </div>

                  {dt.tasks.length === 0 ? (
                    <p className="text-xs italic text-[#9C9A92] dark:text-[#787A82] py-1">
                      No default tasks attached.
                    </p>
                  ) : (
                    <ul className="space-y-1">
                      {dt.tasks.map((task) => (
                        <li
                          key={task.id}
                          className="group/task flex items-center gap-2"
                        >
                          <span
                            className={`w-1.5 h-1.5 rounded-full shrink-0 ${style.dot} opacity-75`}
                          />
                          <input
                            type="text"
                            value={task.label}
                            onChange={(e) =>
                              handleUpdateTaskLabel(dt, task.id, e.target.value)
                            }
                            aria-label="Work item label"
                            className="flex-1 min-w-0 text-sm text-[#1C1B18] dark:text-[#E8E7E3] bg-transparent border border-transparent hover:border-[#E6E5E0] dark:hover:border-[#2A2D34] focus:border-[#1C1B18]/25 dark:focus:border-[#F3F2EE]/25 focus:bg-[#FAF9F6] dark:focus:bg-[#111214] rounded-md px-1.5 py-0.5 -ml-1 focus:outline-none transition-colors"
                          />
                          <button
                            type="button"
                            onClick={() => handleRemoveTask(dt, task.id)}
                            aria-label={`Remove ${task.label}`}
                            className="opacity-0 group-hover/task:opacity-100 focus:opacity-100 p-1 rounded-md text-[#9C9A92] hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 transition-all cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}

                  {/* Inline + Add task input */}
                  <div className="flex items-center gap-1.5 pt-1">
                    <input
                      type="text"
                      value={draftTask}
                      onChange={(e) =>
                        setCardTaskInputs((prev) => ({
                          ...prev,
                          [dt.id]: e.target.value,
                        }))
                      }
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleAddTaskToDayType(dt);
                        }
                      }}
                      placeholder="+ Add task..."
                      className="flex-1 min-w-0 text-xs px-2.5 py-1.5 rounded-lg bg-[#FAF9F6] dark:bg-[#111214] border border-dashed border-[#D8D6CE] dark:border-[#2E323A] text-[#1C1B18] dark:text-[#F3F2EE] placeholder:text-[#9C9A92] focus:outline-none focus:border-solid focus:border-[#1C1B18]/30 dark:focus:border-[#F3F2EE]/30"
                    />
                    {draftTask.trim() && (
                      <button
                        type="button"
                        onClick={() => handleAddTaskToDayType(dt)}
                        className="px-2.5 py-1.5 text-xs font-medium rounded-lg bg-[#1C1B18] text-[#FAF9F6] dark:bg-[#F3F2EE] dark:text-[#111214] cursor-pointer"
                      >
                        Add
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {/* Card Footer */}
              <div className="px-5 py-3 bg-[#FAF9F6]/70 dark:bg-[#14161A] border-t border-[#E6E5E0] dark:border-[#2A2D34] flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => onGoToBroadcastWithBrush(dt.id)}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-[#4A4842] dark:text-[#C4C6CC] hover:text-[#1C1B18] dark:hover:text-[#F3F2EE] transition-colors cursor-pointer"
                >
                  <Paintbrush className="w-3.5 h-3.5" />
                  Paint on board →
                </button>

                {canDelete ? (
                  <button
                    type="button"
                    onClick={() => onDeleteDayType(dt.id)}
                    title="Delete day type"
                    className="inline-flex items-center gap-1 text-xs text-[#9C9A92] hover:text-rose-600 dark:hover:text-rose-400 transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Delete
                  </button>
                ) : (
                  <span className="text-[11px] text-[#9C9A92] dark:text-[#666972]">
                    Core template
                  </span>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Subtle footer note for Exam Day */}
      {examDayType && (
        <div className="flex items-center gap-2.5 px-4 py-3 rounded-xl bg-[#F3F2EE]/70 dark:bg-[#181A1E]/60 border border-[#E6E5E0] dark:border-[#2A2D34] text-xs text-[#6B6962] dark:text-[#9A9CA3]">
          <Calendar className="w-4 h-4 shrink-0 text-[#4A4842] dark:text-[#C4C6CC]" />
          <span>
            <strong className="font-medium text-[#1C1B18] dark:text-[#F3F2EE]">
              {examDayType.name}
            </strong>{' '}
            is automatically anchored to your target Exam Date in Rules &amp; SAs.
          </span>
        </div>
      )}
    </div>
  );
};

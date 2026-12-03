import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Undo2, X } from 'lucide-react';
import type {
  ActiveTab,
  BroadcastMode,
  DayPlan,
  DayType,
  ISODate,
  RebalanceInput,
  SelfAssessment,
  ThemeMode,
} from './types/planner';
import { usePlannerStore } from './state/usePlannerStore';
import { enumerateDates, formatShortDate } from './engine/dates';
import { Header } from './components/Header';
import { SummaryStrip } from './components/SummaryStrip';
import { BroadcastBoard } from './components/BroadcastBoard';
import { DayInspector } from './components/DayInspector';
import { RebalanceModal } from './components/RebalanceModal';
import { DayTypesView } from './components/DayTypesView';
import { ResourcesRulesView } from './components/ResourcesRulesView';

const THEME_STORAGE_KEY = 'tigerx_theme';

interface ToastState {
  message: string;
  canUndo?: boolean;
}

function getInitialTheme(): ThemeMode {
  try {
    const saved = localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === 'dark' || saved === 'light') return saved;
  } catch {
    // ignore storage errors
  }
  return 'light';
}

export function App() {
  const store = usePlannerStore();
  const { state, stats, canUndo, undo } = store;

  const [activeTab, setActiveTab] = useState<ActiveTab>('broadcast');
  const [broadcastMode, setBroadcastMode] = useState<BroadcastMode>('weeks');
  const [selectedDate, setSelectedDate] = useState<ISODate | null>(null);
  const [activeBrushId, setActiveBrushId] = useState<string | null>(null);
  const [spotlightFilter, setSpotlightFilter] = useState<string | null>(null);
  const [rebalanceOpen, setRebalanceOpen] = useState(false);
  const [theme, setTheme] = useState<ThemeMode>(getInitialTheme);
  const [toast, setToast] = useState<ToastState | null>(null);

  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((message: string, allowUndo = false) => {
    setToast({ message, canUndo: allowUndo });
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
      toastTimerRef.current = null;
    }, 4000);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  // Sync theme with <html> dark class and localStorage
  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    try {
      localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // ignore storage errors
    }
  }, [theme]);

  // Global keyboard shortcuts: Escape (close modal, exit paint mode, or close inspector), Cmd/Ctrl+Z (undo)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (rebalanceOpen) {
          setRebalanceOpen(false);
          return;
        }
        if (activeBrushId !== null) {
          setActiveBrushId(null);
          return;
        }
        if (selectedDate !== null) {
          setSelectedDate(null);
          return;
        }
      }

      const isUndoCombo =
        (e.metaKey || e.ctrlKey) &&
        !e.shiftKey &&
        !e.altKey &&
        e.key.toLowerCase() === 'z';

      if (isUndoCombo) {
        const target = e.target as HTMLElement | null;
        const tag = target?.tagName?.toLowerCase();
        const isEditable =
          tag === 'input' ||
          tag === 'textarea' ||
          tag === 'select' ||
          target?.isContentEditable;

        if (!isEditable && canUndo) {
          e.preventDefault();
          undo();
          showToast('Undid last change');
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [rebalanceOpen, activeBrushId, selectedDate, canUndo, undo, showToast]);

  const allDates = useMemo(
    () => enumerateDates(state.config.startDate, state.config.examDate),
    [state.config.startDate, state.config.examDate]
  );

  const selectedDay: DayPlan | null =
    selectedDate && state.days[selectedDate] ? state.days[selectedDate] : null;

  const handleToggleTheme = useCallback(() => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  }, []);

  const handleAutoSpread = useCallback(
    (options?: { ignorePins?: boolean }) => {
      store.runAutoSpread(options);
      showToast(
        options?.ignorePins
          ? 'Schedule reset & auto-spread'
          : 'Schedule auto-spread',
        true
      );
    },
    [store, showToast]
  );

  const handleApplyRebalance = useCallback(
    (input: RebalanceInput) => {
      store.rebalanceFromDate(input);
      setActiveTab('broadcast');
      setRebalanceOpen(false);
      showToast(`Rebalanced from ${formatShortDate(input.fromDate)}`, true);
    },
    [store, showToast]
  );

  const handleExport = useCallback(() => {
    const json = store.exportStateJson();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'tigerx-step2-plan.json';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    showToast('Exported tigerx-step2-plan.json');
  }, [store, showToast]);

  const handleImport = useCallback(
    (json: string) => {
      const result = store.importStateJson(json);
      if (result.ok) {
        setSelectedDate(null);
        setActiveBrushId(null);
        showToast('Imported schedule backup', true);
      } else {
        showToast(`Import failed: ${result.error}`);
      }
      return result;
    },
    [store, showToast]
  );

  const handleResetDefaults = useCallback(() => {
    store.resetToDefaults();
    setSelectedDate(null);
    setActiveBrushId(null);
    setSpotlightFilter(null);
    showToast('Reset to default schedule', true);
  }, [store, showToast]);

  const handleClearForManual = useCallback(() => {
    store.clearScheduleForManual();
    setSelectedDate(null);
    showToast('Board cleared for manual painting', true);
  }, [store, showToast]);

  const handleGoToBroadcastWithBrush = useCallback((dayTypeId: string) => {
    setActiveTab('broadcast');
    setActiveBrushId(dayTypeId);
    setSelectedDate(null);
  }, []);

  const handlePaintDay = useCallback(
    (date: ISODate, dayTypeId: string) => {
      store.setDayType(date, dayTypeId, { pin: true });
    },
    [store]
  );

  const handleUpdateDay = useCallback(
    (date: ISODate, patch: Partial<DayPlan>) => {
      const { date: _ignored, ...rest } = patch;
      store.updateDay(date, rest);
    },
    [store]
  );

  const handleAssignSA = useCallback(
    (date: ISODate, saId: string | undefined, saPart?: 1 | 2) => {
      store.assignSAToDay(date, saId ?? null, saPart);
    },
    [store]
  );

  const handleUpdateDayType = useCallback(
    (id: string, patch: Partial<DayType>) => {
      const { id: _ignored, ...rest } = patch;
      store.updateDayType(id, rest);
    },
    [store]
  );

  const handleUpdateSA = useCallback(
    (id: string, patch: Partial<SelfAssessment>) => {
      const { id: _ignored, ...rest } = patch;
      store.updateSelfAssessment(id, rest);
    },
    [store]
  );

  const handleAddSA = useCallback(
    (sa: Omit<SelfAssessment, 'id'>) => {
      store.addSelfAssessment(sa);
    },
    [store]
  );

  const handleUndoClick = useCallback(() => {
    if (!canUndo) return;
    undo();
    setToast(null);
  }, [canUndo, undo]);

  return (
    <div className="min-h-screen bg-[#FAF9F6] dark:bg-[#111214] text-[#1C1B18] dark:text-[#F3F2EE] flex flex-col">
      <Header
        examName={state.config.examName}
        examDate={state.config.examDate}
        activeTab={activeTab}
        onTabChange={(tab) => {
          setActiveTab(tab);
          if (tab !== 'broadcast') {
            setSelectedDate(null);
            setActiveBrushId(null);
          }
        }}
        onOpenRebalance={() => {
          setSelectedDate(null);
          setActiveBrushId(null);
          setRebalanceOpen(true);
        }}
        unloggedPastDaysCount={stats.unloggedPastDaysCount}
        onAutoSpread={() => handleAutoSpread({ ignorePins: false })}
        canUndo={canUndo}
        onUndo={handleUndoClick}
        theme={theme}
        onToggleTheme={handleToggleTheme}
        onExport={handleExport}
        onImport={handleImport}
        onResetDefaults={handleResetDefaults}
        onClearForManual={handleClearForManual}
      />

      <main className="flex-1">
        {activeTab === 'broadcast' && (
          <>
            <SummaryStrip
              stats={stats}
              dayTypes={state.dayTypes}
              cmsTargetCount={state.config.cmsTargetCount}
              onChangeCmsTarget={(count) =>
                store.updateConfig({ cmsTargetCount: Math.max(0, Math.min(60, count)) })
              }
              onQuickSpread={() => handleAutoSpread({ ignorePins: false })}
              broadcastMode={broadcastMode}
              onBroadcastModeChange={setBroadcastMode}
              activeBrushId={activeBrushId}
              onSelectBrush={(id) => {
                setActiveBrushId(id);
                if (id !== null) setSelectedDate(null);
              }}
              spotlightFilter={spotlightFilter}
              onSpotlightChange={setSpotlightFilter}
            />

            <BroadcastBoard
              state={state}
              mode={broadcastMode}
              selectedDate={selectedDate}
              activeBrushId={activeBrushId}
              spotlightFilter={spotlightFilter}
              onSelectDay={(date) => setSelectedDate(date)}
              onPaintDay={handlePaintDay}
              onSwapDays={store.swapDays}
              onToggleTask={store.toggleDayTask}
              onToggleDayComplete={store.toggleDayComplete}
            />
          </>
        )}

        {activeTab === 'day-types' && (
          <DayTypesView
            dayTypes={state.dayTypes}
            onAddDayType={store.addDayType}
            onUpdateDayType={handleUpdateDayType}
            onDeleteDayType={store.deleteDayType}
            onGoToBroadcastWithBrush={handleGoToBroadcastWithBrush}
          />
        )}

        {activeTab === 'rules' && (
          <ResourcesRulesView
            state={state}
            stats={stats}
            onUpdateConfig={store.updateConfig}
            onUpdateRules={store.updateRules}
            onToggleLeaveDate={store.toggleLeaveDate}
            onAddSA={handleAddSA}
            onUpdateSA={handleUpdateSA}
            onDeleteSA={store.deleteSelfAssessment}
            onReorderSAs={store.reorderSelfAssessments}
            onRunAutoSpread={handleAutoSpread}
            onGoToBroadcast={() => setActiveTab('broadcast')}
          />
        )}
      </main>

      <DayInspector
        day={activeTab === 'broadcast' ? selectedDay : null}
        dayTypes={state.dayTypes}
        selfAssessments={state.selfAssessments}
        allDates={allDates}
        onClose={() => setSelectedDate(null)}
        onSetDayType={store.setDayType}
        onUpdateDay={handleUpdateDay}
        onTogglePin={store.toggleDayPin}
        onToggleSkip={store.toggleDaySkipped}
        onToggleComplete={store.toggleDayComplete}
        onToggleTask={store.toggleDayTask}
        onAddTask={store.addDayTask}
        onRemoveTask={store.removeDayTask}
        onAssignSA={handleAssignSA}
        onSwapDays={store.swapDays}
      />

      <RebalanceModal
        isOpen={rebalanceOpen}
        state={state}
        onClose={() => setRebalanceOpen(false)}
        onApply={handleApplyRebalance}
      />

      {/* Subtle Bottom-Center Toast */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-5 left-1/2 -translate-x-1/2 z-50 flex items-center gap-3 px-4 py-2.5 rounded-full bg-[#1C1B18] text-[#FAF9F6] dark:bg-[#F3F2EE] dark:text-[#111214] shadow-lg text-xs font-medium"
        >
          <span>{toast.message}</span>
          {toast.canUndo && canUndo && (
            <button
              type="button"
              onClick={handleUndoClick}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white/15 hover:bg-white/25 dark:bg-black/10 dark:hover:bg-black/20 transition-colors cursor-pointer"
            >
              <Undo2 className="w-3 h-3" />
              Undo
            </button>
          )}
          <button
            type="button"
            onClick={() => setToast(null)}
            aria-label="Dismiss notification"
            className="opacity-70 hover:opacity-100 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}

export default App;

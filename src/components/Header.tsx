import React, { useEffect, useRef, useState } from 'react';
import {
  Download,
  Eraser,
  Moon,
  MoreHorizontal,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Sun,
  Undo2,
  Upload,
} from 'lucide-react';
import type { ActiveTab, ISODate, ThemeMode } from '../types/planner';
import { diffDays, formatShortDate, getTodayISO } from '../engine/dates';

export interface HeaderProps {
  examName: string;
  examDate: ISODate;
  activeTab: ActiveTab;
  onTabChange: (tab: ActiveTab) => void;
  onOpenRebalance: () => void;
  unloggedPastDaysCount?: number;
  onAutoSpread: () => void;
  canUndo: boolean;
  onUndo: () => void;
  theme: ThemeMode;
  onToggleTheme: () => void;
  onExport: () => void;
  onImport: (json: string) => { ok: true } | { ok: false; error: string };
  onResetDefaults: () => void;
  onClearForManual: () => void;
}

const TABS: { id: ActiveTab; label: string }[] = [
  { id: 'broadcast', label: 'Broadcast' },
  { id: 'day-types', label: 'Day Types' },
  { id: 'rules', label: 'Rules & SAs' },
];

export const Header: React.FC<HeaderProps> = ({
  examName,
  examDate,
  activeTab,
  onTabChange,
  onOpenRebalance,
  unloggedPastDaysCount = 0,
  onAutoSpread,
  canUndo,
  onUndo,
  theme,
  onToggleTheme,
  onExport,
  onImport,
  onResetDefaults,
  onClearForManual,
}) => {
  const [menuOpen, setMenuOpen] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const daysLeft = diffDays(getTodayISO(), examDate);
  const shortExamName = examName.replace(/^USMLE\s+/i, '').trim() || 'Step 2 CK';

  const daysLeftLabel =
    daysLeft > 0 ? `${daysLeft}d left` : daysLeft === 0 ? 'Exam today' : `${Math.abs(daysLeft)}d ago`;

  useEffect(() => {
    if (!menuOpen) {
      setConfirmReset(false);
      setImportError(null);
      return;
    }

    const handleClickOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMenuOpen(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [menuOpen]);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const content = typeof reader.result === 'string' ? reader.result : '';
      const result = onImport(content);
      if (result.ok) {
        setImportError(null);
        setMenuOpen(false);
      } else {
        setImportError(result.error);
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  return (
    <header className="sticky top-0 z-30 h-14 border-b border-[#E6E5E0] dark:border-[#2A2D34] bg-[#FAF9F6]/85 dark:bg-[#111214]/85 backdrop-blur-md">
      <div className="max-w-[1440px] mx-auto h-full px-4 sm:px-6 flex items-center justify-between gap-3">
        {/* Left: Brand & Exam Context */}
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="flex items-center gap-2 shrink-0">
            <div
              className="w-6 h-6 rounded-md bg-[#1C1B18] dark:bg-[#F3F2EE] flex items-center justify-center shrink-0"
              aria-hidden="true"
            >
              <svg
                width="13"
                height="13"
                viewBox="0 0 14 14"
                fill="none"
                className="text-[#FAF9F6] dark:text-[#111214]"
              >
                <path
                  d="M2.5 2.5L11.5 11.5M11.5 2.5L2.5 11.5"
                  stroke="currentColor"
                  strokeWidth="1.9"
                  strokeLinecap="round"
                />
                <circle cx="7" cy="2.2" r="1.1" fill="currentColor" />
              </svg>
            </div>
            <span className="hidden md:inline font-semibold tracking-tight text-[15px] text-[#1C1B18] dark:text-[#F3F2EE]">
              TigerX
            </span>
          </div>

          <span
            className="hidden lg:inline-block h-3.5 w-px bg-[#E0DFD8] dark:bg-[#2E3139]"
            aria-hidden="true"
          />

          <div className="hidden lg:flex items-center gap-2 min-w-0">
            <span className="text-xs text-[#6B6860] dark:text-[#9A9890] truncate">
              {shortExamName} · {formatShortDate(examDate)}
            </span>
            <span className="text-[11px] font-medium tabular-nums px-2 py-0.5 rounded-full bg-[#EFECE6] dark:bg-[#20232A] text-[#57544D] dark:text-[#A9A79F] shrink-0">
              {daysLeftLabel}
            </span>
          </div>
        </div>

        {/* Center: 3-Tab Segmented Control */}
        <nav
          aria-label="Primary navigation"
          className="flex items-center p-0.5 rounded-lg bg-[#EFECE6]/90 dark:bg-[#1B1D22] border border-[#E6E5E0]/80 dark:border-[#2A2D34]"
        >
          {TABS.map((tab) => {
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => onTabChange(tab.id)}
                className={`px-3 py-1 rounded-md text-xs font-medium transition-all duration-150 cursor-pointer whitespace-nowrap ${
                  isActive
                    ? 'bg-white dark:bg-[#282B33] text-[#1C1B18] dark:text-[#F3F2EE] shadow-2xs'
                    : 'text-[#6B6860] dark:text-[#9A9890] hover:text-[#1C1B18] dark:hover:text-[#F3F2EE]'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </nav>

        {/* Right: Actions */}
        <div className="flex items-center gap-1.5 shrink-0">
          {canUndo && (
            <button
              type="button"
              onClick={onUndo}
              title="Undo (⌘Z)"
              aria-label="Undo"
              className="h-8 w-8 inline-flex items-center justify-center rounded-lg text-[#5C5A52] dark:text-[#A3A199] hover:text-[#1C1B18] dark:hover:text-[#F3F2EE] hover:bg-[#EFECE6] dark:hover:bg-[#22252C] transition-colors cursor-pointer"
            >
              <Undo2 className="w-4 h-4" />
            </button>
          )}

          <button
            type="button"
            onClick={onOpenRebalance}
            title={
              unloggedPastDaysCount > 0
                ? `Catch up & redistribute remaining work (${unloggedPastDaysCount} past days)`
                : 'Catch up & rebalance schedule'
            }
            aria-label="Rebalance schedule"
            className="h-8 px-3 inline-flex items-center gap-1.5 rounded-lg text-xs font-medium bg-white dark:bg-[#181A1E] border border-[#E6E5E0] dark:border-[#2A2D34] text-[#1C1B18] dark:text-[#F3F2EE] hover:bg-[#F3F2EE] dark:hover:bg-[#22252C] transition-colors cursor-pointer"
          >
            <SlidersHorizontal className="w-3.5 h-3.5 text-[#5C5A52] dark:text-[#A3A199]" />
            <span className="hidden md:inline">Rebalance</span>
            {unloggedPastDaysCount > 0 && (
              <span
                aria-hidden="true"
                className="w-1.5 h-1.5 rounded-full bg-amber-500 shrink-0"
              />
            )}
          </button>

          <button
            type="button"
            onClick={onAutoSpread}
            className="h-8 px-2.5 md:px-3 inline-flex items-center gap-1.5 rounded-lg text-xs font-medium bg-[#1C1B18] hover:bg-[#31302B] text-[#FAF9F6] dark:bg-[#F3F2EE] dark:hover:bg-[#E2E0D8] dark:text-[#111214] transition-colors cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span className="hidden md:inline">Auto-Spread</span>
          </button>

          <button
            type="button"
            onClick={onToggleTheme}
            title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            className="h-8 w-8 inline-flex items-center justify-center rounded-lg text-[#5C5A52] dark:text-[#A3A199] hover:text-[#1C1B18] dark:hover:text-[#F3F2EE] hover:bg-[#EFECE6] dark:hover:bg-[#22252C] transition-colors cursor-pointer"
          >
            {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>

          {/* Overflow Menu */}
          <div className="relative" ref={menuRef}>
            <button
              type="button"
              onClick={() => setMenuOpen((prev) => !prev)}
              aria-label="More options"
              aria-expanded={menuOpen}
              className="h-8 w-8 inline-flex items-center justify-center rounded-lg text-[#5C5A52] dark:text-[#A3A199] hover:text-[#1C1B18] dark:hover:text-[#F3F2EE] hover:bg-[#EFECE6] dark:hover:bg-[#22252C] transition-colors cursor-pointer"
            >
              <MoreHorizontal className="w-4 h-4" />
            </button>

            <input
              ref={fileInputRef}
              type="file"
              accept=".json,application/json"
              onChange={handleFileChange}
              className="hidden"
            />

            {menuOpen && (
              <div className="absolute right-0 mt-1.5 w-60 rounded-xl bg-white dark:bg-[#181A1E] border border-[#E6E5E0] dark:border-[#2A2D34] shadow-lg py-1.5 z-50">
                <button
                  type="button"
                  onClick={() => {
                    onExport();
                    setMenuOpen(false);
                  }}
                  className="w-full px-3.5 py-2 text-left text-xs text-[#1C1B18] dark:text-[#F3F2EE] hover:bg-[#F5F4F0] dark:hover:bg-[#22252C] flex items-center gap-2.5 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5 text-[#7A776E] dark:text-[#8E8C84]" />
                  Export Backup JSON
                </button>

                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="w-full px-3.5 py-2 text-left text-xs text-[#1C1B18] dark:text-[#F3F2EE] hover:bg-[#F5F4F0] dark:hover:bg-[#22252C] flex items-center gap-2.5 cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5 text-[#7A776E] dark:text-[#8E8C84]" />
                  Import Backup JSON
                </button>

                {importError && (
                  <div className="mx-3 my-1 px-2.5 py-1.5 rounded-md bg-rose-50 dark:bg-rose-950/40 text-[11px] text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-900/60">
                    {importError}
                  </div>
                )}

                <div className="my-1.5 border-t border-[#E6E5E0] dark:border-[#2A2D34]" />

                <button
                  type="button"
                  onClick={() => {
                    onClearForManual();
                    setMenuOpen(false);
                  }}
                  className="w-full px-3.5 py-2 text-left text-xs text-[#1C1B18] dark:text-[#F3F2EE] hover:bg-[#F5F4F0] dark:hover:bg-[#22252C] flex items-center gap-2.5 cursor-pointer"
                >
                  <Eraser className="w-3.5 h-3.5 text-[#7A776E] dark:text-[#8E8C84]" />
                  Clear Board for Manual Painting
                </button>

                {!confirmReset ? (
                  <button
                    type="button"
                    onClick={() => setConfirmReset(true)}
                    className="w-full px-3.5 py-2 text-left text-xs text-rose-600 dark:text-rose-400 hover:bg-rose-50/70 dark:hover:bg-rose-950/30 flex items-center gap-2.5 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Reset to Defaults
                  </button>
                ) : (
                  <div className="px-3.5 py-2 bg-rose-50/60 dark:bg-rose-950/20">
                    <p className="text-[11px] text-rose-700 dark:text-rose-300 mb-2">
                      Reset all days, types & rules?
                    </p>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          onResetDefaults();
                          setConfirmReset(false);
                          setMenuOpen(false);
                        }}
                        className="px-2.5 py-1 rounded-md text-[11px] font-medium bg-rose-600 hover:bg-rose-700 text-white cursor-pointer"
                      >
                        Reset
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmReset(false)}
                        className="px-2.5 py-1 rounded-md text-[11px] font-medium text-[#5C5A52] dark:text-[#A3A199] hover:bg-[#EFECE6] dark:hover:bg-[#22252C] cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </header>
  );
};

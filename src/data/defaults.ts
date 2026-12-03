import type {
  AccentColor,
  DayTaskInstance,
  DayType,
  PlannerConfig,
  SelfAssessment,
} from '../types/planner';

export const PLANNER_SCHEMA_VERSION = 1;

export const ACCENT_ORDER: AccentColor[] = [
  'sage',
  'teal',
  'amber',
  'indigo',
  'lavender',
  'stone',
  'rose',
  'ink',
];

export const ACCENT_STYLES: Record<
  AccentColor,
  {
    label: string;
    dot: string;
    bg: string;
    bgHover: string;
    border: string;
    text: string;
    badgeBg: string;
    bar: string;
  }
> = {
  sage: {
    label: 'Sage',
    dot: 'bg-emerald-600 dark:bg-emerald-400',
    bg: 'bg-emerald-50/75 dark:bg-emerald-950/35',
    bgHover: 'hover:bg-emerald-50 dark:hover:bg-emerald-950/55',
    border: 'border-emerald-200/80 dark:border-emerald-800/60',
    text: 'text-emerald-900 dark:text-emerald-200',
    badgeBg: 'bg-emerald-100/80 dark:bg-emerald-900/50',
    bar: 'bg-emerald-600/80 dark:bg-emerald-400/80',
  },
  teal: {
    label: 'Teal',
    dot: 'bg-teal-600 dark:bg-teal-400',
    bg: 'bg-teal-50/75 dark:bg-teal-950/35',
    bgHover: 'hover:bg-teal-50 dark:hover:bg-teal-950/55',
    border: 'border-teal-200/80 dark:border-teal-800/60',
    text: 'text-teal-900 dark:text-teal-200',
    badgeBg: 'bg-teal-100/80 dark:bg-teal-900/50',
    bar: 'bg-teal-600/80 dark:bg-teal-400/80',
  },
  amber: {
    label: 'Amber',
    dot: 'bg-amber-600 dark:bg-amber-400',
    bg: 'bg-amber-50/75 dark:bg-amber-950/30',
    bgHover: 'hover:bg-amber-50 dark:hover:bg-amber-950/50',
    border: 'border-amber-200/85 dark:border-amber-800/55',
    text: 'text-amber-950 dark:text-amber-200',
    badgeBg: 'bg-amber-100/85 dark:bg-amber-900/45',
    bar: 'bg-amber-500/85 dark:bg-amber-400/80',
  },
  indigo: {
    label: 'Indigo',
    dot: 'bg-indigo-600 dark:bg-indigo-400',
    bg: 'bg-indigo-50/75 dark:bg-indigo-950/35',
    bgHover: 'hover:bg-indigo-50 dark:hover:bg-indigo-950/55',
    border: 'border-indigo-200/80 dark:border-indigo-800/60',
    text: 'text-indigo-950 dark:text-indigo-200',
    badgeBg: 'bg-indigo-100/80 dark:bg-indigo-900/50',
    bar: 'bg-indigo-600/80 dark:bg-indigo-400/80',
  },
  lavender: {
    label: 'Lavender',
    dot: 'bg-violet-500 dark:bg-violet-400',
    bg: 'bg-violet-50/70 dark:bg-violet-950/35',
    bgHover: 'hover:bg-violet-50 dark:hover:bg-violet-950/55',
    border: 'border-violet-200/80 dark:border-violet-800/60',
    text: 'text-violet-950 dark:text-violet-200',
    badgeBg: 'bg-violet-100/80 dark:bg-violet-900/50',
    bar: 'bg-violet-500/80 dark:bg-violet-400/80',
  },
  stone: {
    label: 'Stone',
    dot: 'bg-stone-500 dark:bg-stone-400',
    bg: 'bg-stone-100/70 dark:bg-stone-800/40',
    bgHover: 'hover:bg-stone-100 dark:hover:bg-stone-800/65',
    border: 'border-stone-200/90 dark:border-stone-700/70',
    text: 'text-stone-800 dark:text-stone-200',
    badgeBg: 'bg-stone-200/75 dark:bg-stone-700/60',
    bar: 'bg-stone-500/75 dark:bg-stone-400/75',
  },
  rose: {
    label: 'Rose',
    dot: 'bg-rose-500 dark:bg-rose-400',
    bg: 'bg-rose-50/60 dark:bg-rose-950/25',
    bgHover: 'hover:bg-rose-50/90 dark:hover:bg-rose-950/45',
    border: 'border-rose-200/80 dark:border-rose-800/50',
    text: 'text-rose-900 dark:text-rose-200',
    badgeBg: 'bg-rose-100/75 dark:bg-rose-900/45',
    bar: 'bg-rose-500/75 dark:bg-rose-400/75',
  },
  ink: {
    label: 'Ink',
    dot: 'bg-[#1C1B18] dark:bg-[#F3F2EE]',
    bg: 'bg-[#1C1B18] dark:bg-[#F3F2EE]',
    bgHover: 'hover:bg-[#2E2C27] dark:hover:bg-[#E4E2DC]',
    border: 'border-[#1C1B18] dark:border-[#F3F2EE]',
    text: 'text-[#FAF9F6] dark:text-[#111214]',
    badgeBg: 'bg-white/15 dark:bg-black/10',
    bar: 'bg-[#1C1B18] dark:bg-[#F3F2EE]',
  },
};

export const DEFAULT_DAY_TYPES: DayType[] = [
  {
    id: 'cms-book',
    name: 'CMS + Book',
    shortName: 'CMS + Book',
    color: 'sage',
    role: 'cms',
    cmsCount: 2,
    tasks: [
      { id: 'cms-book-1', label: '2 CMS Forms' },
      { id: 'cms-book-2', label: 'Read Book / Notes' },
    ],
  },
  {
    id: 'cms-sketchy',
    name: 'CMS + Sketchy',
    shortName: 'CMS + Sketchy',
    color: 'teal',
    role: 'cms',
    cmsCount: 2,
    tasks: [
      { id: 'cms-sketchy-1', label: '2 CMS Forms' },
      { id: 'cms-sketchy-2', label: 'Sketchy Review' },
    ],
  },
  {
    id: 'amboss',
    name: 'AMBOSS 100 Qs',
    shortName: 'AMBOSS 100',
    color: 'amber',
    role: 'amboss',
    cmsCount: 0,
    tasks: [
      { id: 'amboss-1', label: '100 AMBOSS Questions' },
      { id: 'amboss-2', label: 'Review Incorrects' },
    ],
  },
  {
    id: 'sa-take',
    name: 'SA Day 1 (Take)',
    shortName: 'SA Take',
    color: 'indigo',
    role: 'sa',
    cmsCount: 0,
    tasks: [
      { id: 'sa-take-1', label: 'Take Self Assessment' },
      { id: 'sa-take-2', label: 'Initial Score & Flagging' },
    ],
    builtIn: true,
  },
  {
    id: 'sa-review',
    name: 'SA Day 2 (Review)',
    shortName: 'SA Review',
    color: 'lavender',
    role: 'sa',
    cmsCount: 0,
    tasks: [
      { id: 'sa-review-1', label: 'Deep Review All Blocks' },
      { id: 'sa-review-2', label: 'Log Weak Concepts' },
    ],
    builtIn: true,
  },
  {
    id: 'review',
    name: 'Review / Buffer',
    shortName: 'Review',
    color: 'stone',
    role: 'custom',
    cmsCount: 0,
    tasks: [
      { id: 'review-1', label: 'Weak Areas & Incorrects' },
      { id: 'review-2', label: 'Light Rapid Review' },
    ],
  },
  {
    id: 'open',
    name: 'Open / Unassigned',
    shortName: 'Open',
    color: 'stone',
    role: 'custom',
    cmsCount: 0,
    tasks: [],
  },
  {
    id: 'leave',
    name: 'Leave / Off',
    shortName: 'Leave',
    color: 'rose',
    role: 'leave',
    cmsCount: 0,
    tasks: [{ id: 'leave-1', label: 'Rest & Recharge' }],
    builtIn: true,
  },
  {
    id: 'exam',
    name: 'Exam Day',
    shortName: 'Exam Day',
    color: 'ink',
    role: 'exam',
    cmsCount: 0,
    tasks: [{ id: 'exam-1', label: 'USMLE Step 2 CK' }],
    builtIn: true,
  },
];

export const DEFAULT_SELF_ASSESSMENTS: SelfAssessment[] = [
  {
    id: 'sa-nbme-10',
    name: 'NBME 10',
    category: 'NBME',
    durationDays: 2,
    completed: false,
  },
  {
    id: 'sa-nbme-11',
    name: 'NBME 11',
    category: 'NBME',
    durationDays: 2,
    completed: false,
  },
  {
    id: 'sa-nbme-12',
    name: 'NBME 12',
    category: 'NBME',
    durationDays: 2,
    completed: false,
  },
  {
    id: 'sa-uwsa-1',
    name: 'UWSA 1',
    category: 'UWSA',
    durationDays: 2,
    completed: false,
  },
  {
    id: 'sa-nbme-13',
    name: 'NBME 13',
    category: 'NBME',
    durationDays: 2,
    completed: false,
  },
  {
    id: 'sa-amboss',
    name: 'AMBOSS SA',
    category: 'AMBOSS SA',
    durationDays: 1,
    completed: false,
  },
  {
    id: 'sa-nbme-14',
    name: 'NBME 14',
    category: 'NBME',
    durationDays: 2,
    completed: false,
  },
  {
    id: 'sa-nbme-15',
    name: 'NBME 15',
    category: 'NBME',
    durationDays: 2,
    completed: false,
  },
  {
    id: 'sa-free120',
    name: 'Free 120',
    category: 'F120',
    durationDays: 1,
    completed: false,
  },
];

export const DEFAULT_CONFIG: PlannerConfig = {
  examName: 'USMLE Step 2 CK',
  startDate: '2026-12-03',
  examDate: '2027-01-28',
  cmsTargetCount: 30,
  leaveDates: [
    '2026-12-06',
    '2026-12-07',
    '2026-12-25',
    '2026-12-26',
    '2026-12-27',
    '2026-12-28',
  ],
  rules: {
    cyclePattern: [
      'cms-book',
      'cms-book',
      'amboss',
      'cms-book',
      'cms-sketchy',
      'amboss',
    ],
    saPlacement: 'even',
    anchorFinalSAToPreExam: true,
    overflowFill: 'review',
  },
};

export function createDefaultDayTasks(dayType: DayType): DayTaskInstance[] {
  return dayType.tasks.map((task) => ({
    id: task.id,
    label: task.label,
    done: false,
  }));
}

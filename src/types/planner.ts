export type ISODate = string; // 'YYYY-MM-DD'
export type DayTypeRole = 'cms' | 'amboss' | 'sa' | 'leave' | 'exam' | 'custom';
export type AccentColor =
  | 'sage'
  | 'teal'
  | 'amber'
  | 'indigo'
  | 'lavender'
  | 'stone'
  | 'rose'
  | 'ink';

export interface WorkItemTemplate {
  id: string;
  label: string;
}

export interface DayType {
  id: string;
  name: string;
  shortName: string;
  color: AccentColor;
  role: DayTypeRole;
  cmsCount: number;
  tasks: WorkItemTemplate[];
  builtIn?: boolean;
}

export type SACategory = 'NBME' | 'UWSA' | 'F120' | 'AMBOSS SA';

export interface SelfAssessment {
  id: string;
  name: string;
  category: SACategory;
  durationDays: 1 | 2;
  completed: boolean;
  score?: string;
}

export interface DayTaskInstance {
  id: string;
  label: string;
  done: boolean;
}

export interface DayPlan {
  date: ISODate;
  dayTypeId: string;
  pinned: boolean;
  completed: boolean;
  skipped?: boolean;
  cmsDone?: number;
  inLeaveBreak?: boolean;
  cmsRange?: [number, number];
  cmsLabel?: string;
  saId?: string;
  saPart?: 1 | 2;
  tasks: DayTaskInstance[];
  note: string;
}

export type SAPlacementMode = 'even' | 'backloaded';
export type OverflowFillMode = 'review' | 'amboss' | 'open';

export interface AutoSpreadRules {
  cyclePattern: string[];
  saPlacement: SAPlacementMode;
  anchorFinalSAToPreExam: boolean;
  overflowFill: OverflowFillMode;
  preSaDayTypeId?: string | null;
  postSaDayTypeId?: string | null;
  leaveBridgeDayTypeId?: string | null;
  leaveBridgeEveryDays?: 1 | 2 | 3;
}

export interface PlannerConfig {
  examName: string;
  startDate: ISODate;
  examDate: ISODate;
  cmsTargetCount: number;
  leaveDates: ISODate[];
  rules: AutoSpreadRules;
  cmsCompletedOffset?: number;
  lastRebalanceDate?: ISODate;
}

export interface PlannerState {
  version: number;
  config: PlannerConfig;
  dayTypes: DayType[];
  selfAssessments: SelfAssessment[];
  days: Record<ISODate, DayPlan>;
}

export interface ScheduleStats {
  totalCalendarDays: number;
  studyDaysAvailable: number;
  leaveDaysCount: number;
  cmsScheduledForms: number;
  cmsTargetForms: number;
  cmsCompletedForms: number;
  cmsDaysCount: number;
  saScheduledCount: number;
  saTotalCount: number;
  saDaysRequired: number;
  saDaysScheduled: number;
  ambossDaysCount: number;
  reviewDaysCount: number;
  completedDaysCount: number;
  skippedDaysCount: number;
  remainingStudyDays: number;
  unloggedPastDaysCount: number;
  unplacedSAs: SelfAssessment[];
  cmsShortfall: number;
}

export type PastDayStatus = 'done' | 'partial' | 'skipped';

export interface PastDayRecapUpdate {
  status: PastDayStatus;
  cmsDone?: number;
}

export interface RebalanceInput {
  fromDate: ISODate;
  pastDayUpdates: Record<ISODate, PastDayRecapUpdate>;
  completedSAIds: string[];
  cmsDoneTotal: number;
  cmsTargetCount?: number;
  keepPinnedFuture: boolean;
}

export interface RebalancePreview {
  fromDate: ISODate;
  remainingStudyDays: number;
  cmsRemaining: number;
  cmsDaysNeeded: number;
  saRemainingCount: number;
  saDaysNeeded: number;
  ambossDaysProjected: number;
  bufferDaysProjected: number;
  shortfallDays: number;
  unplacedSAsCount: number;
  cmsShortfall: number;
}

export type ActiveTab = 'broadcast' | 'day-types' | 'rules';
export type BroadcastMode = 'weeks' | 'wall' | 'agenda';
export type ThemeMode = 'light' | 'dark';

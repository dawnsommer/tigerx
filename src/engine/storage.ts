import { PLANNER_SCHEMA_VERSION } from '../data/defaults';
import type { PlannerState } from '../types/planner';
import { diffDays, isValidISODate } from './dates';
import { createInitialPlannerState } from './scheduler';

export const STORAGE_KEY = 'tigerx_planner_v1';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Validates and parses an imported JSON string into a `PlannerState`.
 */
export function parseImportedPlannerJSON(
  raw: string
): { ok: true; state: PlannerState } | { ok: false; error: string } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { ok: false, error: 'Invalid JSON format.' };
  }

  if (!isRecord(parsed)) {
    return { ok: false, error: 'Planner data must be a JSON object.' };
  }

  const { config, dayTypes, selfAssessments, days } = parsed;

  if (!isRecord(config)) {
    return { ok: false, error: 'Missing or invalid "config" object.' };
  }

  if (!isValidISODate(config.startDate) || !isValidISODate(config.examDate)) {
    return {
      ok: false,
      error: 'Config must include valid YYYY-MM-DD startDate and examDate.',
    };
  }

  if (diffDays(config.startDate, config.examDate) < 0) {
    return {
      ok: false,
      error: 'examDate must be on or after startDate.',
    };
  }

  if (
    typeof config.cmsTargetCount !== 'number' ||
    !Number.isFinite(config.cmsTargetCount) ||
    config.cmsTargetCount < 0
  ) {
    return {
      ok: false,
      error: 'Config must include a valid non-negative cmsTargetCount.',
    };
  }

  if (!Array.isArray(config.leaveDates) || !config.leaveDates.every(isValidISODate)) {
    return {
      ok: false,
      error: 'Config leaveDates must be an array of YYYY-MM-DD dates.',
    };
  }

  if (!isRecord(config.rules) || !Array.isArray(config.rules.cyclePattern)) {
    return {
      ok: false,
      error: 'Config must include valid auto-spread rules.',
    };
  }

  const optionalRuleIds = [
    'preSaDayTypeId',
    'postSaDayTypeId',
    'leaveBridgeDayTypeId',
  ] as const;
  for (const key of optionalRuleIds) {
    const val = config.rules[key];
    if (val !== undefined && val !== null && typeof val !== 'string') {
      return {
        ok: false,
        error: `Config rules.${key} must be a string or null when provided.`,
      };
    }
  }
  if (
    config.rules.leaveBridgeEveryDays !== undefined &&
    config.rules.leaveBridgeEveryDays !== 1 &&
    config.rules.leaveBridgeEveryDays !== 2 &&
    config.rules.leaveBridgeEveryDays !== 3
  ) {
    return {
      ok: false,
      error: 'Config rules.leaveBridgeEveryDays must be 1, 2, or 3 when provided.',
    };
  }

  if (
    config.cmsCompletedOffset !== undefined &&
    (typeof config.cmsCompletedOffset !== 'number' ||
      !Number.isFinite(config.cmsCompletedOffset))
  ) {
    return {
      ok: false,
      error: 'Config cmsCompletedOffset must be a finite number when provided.',
    };
  }

  if (
    config.lastRebalanceDate !== undefined &&
    !isValidISODate(config.lastRebalanceDate)
  ) {
    return {
      ok: false,
      error: 'Config lastRebalanceDate must be a valid YYYY-MM-DD date when provided.',
    };
  }

  if (!Array.isArray(dayTypes) || dayTypes.length === 0) {
    return {
      ok: false,
      error: 'dayTypes must be a non-empty array.',
    };
  }

  for (const dt of dayTypes) {
    if (
      !isRecord(dt) ||
      typeof dt.id !== 'string' ||
      typeof dt.name !== 'string' ||
      typeof dt.role !== 'string' ||
      typeof dt.cmsCount !== 'number' ||
      !Array.isArray(dt.tasks)
    ) {
      return {
        ok: false,
        error: 'One or more dayTypes entries are malformed.',
      };
    }
  }

  if (!Array.isArray(selfAssessments)) {
    return {
      ok: false,
      error: 'selfAssessments must be an array.',
    };
  }

  for (const sa of selfAssessments) {
    if (
      !isRecord(sa) ||
      typeof sa.id !== 'string' ||
      typeof sa.name !== 'string' ||
      (sa.durationDays !== 1 && sa.durationDays !== 2)
    ) {
      return {
        ok: false,
        error: 'One or more selfAssessments entries are malformed.',
      };
    }
  }

  if (!isRecord(days)) {
    return {
      ok: false,
      error: 'days must be an object keyed by YYYY-MM-DD date.',
    };
  }

  for (const [dateKey, dayVal] of Object.entries(days)) {
    if (
      !isValidISODate(dateKey) ||
      !isRecord(dayVal) ||
      typeof dayVal.dayTypeId !== 'string' ||
      !Array.isArray(dayVal.tasks)
    ) {
      return {
        ok: false,
        error: `Invalid day entry for date "${dateKey}".`,
      };
    }
    if (dayVal.skipped !== undefined && typeof dayVal.skipped !== 'boolean') {
      return {
        ok: false,
        error: `Invalid skipped flag for date "${dateKey}".`,
      };
    }
    if (
      dayVal.cmsDone !== undefined &&
      (typeof dayVal.cmsDone !== 'number' ||
        !Number.isFinite(dayVal.cmsDone) ||
        dayVal.cmsDone < 0)
    ) {
      return {
        ok: false,
        error: `Invalid cmsDone value for date "${dateKey}".`,
      };
    }
  }

  const version =
    typeof parsed.version === 'number' ? parsed.version : PLANNER_SCHEMA_VERSION;

  const validatedState: PlannerState = {
    ...(parsed as unknown as PlannerState),
    version,
  };

  return { ok: true, state: validatedState };
}

/**
 * Serializes `PlannerState` to formatted JSON for export / backup.
 */
export function exportPlannerJSON(state: PlannerState): string {
  return JSON.stringify(state, null, 2);
}

/**
 * Loads `PlannerState` from localStorage, falling back to a freshly generated
 * initial schedule if unavailable or corrupted.
 */
export function loadPlannerState(): PlannerState {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return createInitialPlannerState();
    }
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return createInitialPlannerState();
    }
    const result = parseImportedPlannerJSON(raw);
    if (result.ok) {
      return result.state;
    }
    return createInitialPlannerState();
  } catch {
    return createInitialPlannerState();
  }
}

/**
 * Persists `PlannerState` to localStorage safely.
 */
export function savePlannerState(state: PlannerState): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return;
    }
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota or private-mode errors gracefully
  }
}

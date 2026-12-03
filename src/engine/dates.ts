import type { ISODate } from '../types/planner';

const SHORT_MONTHS = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
] as const;

const LONG_MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
] as const;

const SHORT_WEEKDAYS = [
  'Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat',
] as const;

const MS_PER_DAY = 86_400_000;

/**
 * Parse a YYYY-MM-DD string into a UTC timestamp (milliseconds at 00:00:00 UTC).
 */
function parseISODateToUTC(date: ISODate): number {
  const [year, month, day] = date.split('-').map(Number);
  return Date.UTC(year, month - 1, day);
}

/**
 * Format a UTC timestamp back into YYYY-MM-DD.
 */
function formatUTCToISODate(utcMs: number): ISODate {
  const d = new Date(utcMs);
  const year = d.getUTCFullYear();
  const month = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Validate whether a string is a valid YYYY-MM-DD calendar date.
 */
export function isValidISODate(value: unknown): value is ISODate {
  if (typeof value !== 'string') return false;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const utcMs = Date.UTC(year, month - 1, day);
  return formatUTCToISODate(utcMs) === value;
}

/**
 * Add `n` calendar days (positive or negative) to an ISODate using pure UTC math.
 */
export function addDays(date: ISODate, n: number): ISODate {
  const utcMs = parseISODateToUTC(date);
  return formatUTCToISODate(utcMs + n * MS_PER_DAY);
}

/**
 * Return the signed number of days from `from` to `to` (`to - from`).
 */
export function diffDays(from: ISODate, to: ISODate): number {
  const fromMs = parseISODateToUTC(from);
  const toMs = parseISODateToUTC(to);
  return Math.round((toMs - fromMs) / MS_PER_DAY);
}

/**
 * Enumerate every calendar date from `start` through `end` inclusive.
 * Returns an empty array if `start > end`.
 */
export function enumerateDates(start: ISODate, end: ISODate): ISODate[] {
  const total = diffDays(start, end);
  if (total < 0) return [];
  const startMs = parseISODateToUTC(start);
  const result: ISODate[] = new Array(total + 1);
  for (let i = 0; i <= total; i++) {
    result[i] = formatUTCToISODate(startMs + i * MS_PER_DAY);
  }
  return result;
}

/**
 * Day of week: 0 = Sun, 1 = Mon, ..., 6 = Sat.
 */
export function getDayOfWeek(date: ISODate): number {
  return new Date(parseISODateToUTC(date)).getUTCDay();
}

/**
 * Monday-based day of week: 0 = Mon, 1 = Tue, ..., 6 = Sun.
 */
export function getMondayBasedDayOfWeek(date: ISODate): number {
  return (getDayOfWeek(date) + 6) % 7;
}

/**
 * Short display date, e.g. "Dec 3".
 */
export function formatShortDate(date: ISODate): string {
  const d = new Date(parseISODateToUTC(date));
  return `${SHORT_MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}`;
}

/**
 * Full display date, e.g. "Thu, Dec 3, 2026".
 */
export function formatFullDate(date: ISODate): string {
  const d = new Date(parseISODateToUTC(date));
  const weekday = SHORT_WEEKDAYS[d.getUTCDay()];
  const month = SHORT_MONTHS[d.getUTCMonth()];
  return `${weekday}, ${month} ${d.getUTCDate()}, ${d.getUTCFullYear()}`;
}

/**
 * Month and year display, e.g. "December 2026".
 */
export function formatMonthYear(date: ISODate): string {
  const d = new Date(parseISODateToUTC(date));
  return `${LONG_MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

/**
 * Local calendar today formatted as YYYY-MM-DD.
 */
export function getTodayISO(): ISODate {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Group a chronological list of dates into Mon–Sun 7-column calendar rows,
 * with `null` padding before the first date and after the last date.
 */
export function groupDatesIntoWeeks(dates: ISODate[]): (ISODate | null)[][] {
  if (dates.length === 0) return [];

  const weeks: (ISODate | null)[][] = [];
  const leadingNulls = getMondayBasedDayOfWeek(dates[0]);
  let currentRow: (ISODate | null)[] = Array.from({ length: leadingNulls }, () => null);

  for (const date of dates) {
    currentRow.push(date);
    if (currentRow.length === 7) {
      weeks.push(currentRow);
      currentRow = [];
    }
  }

  if (currentRow.length > 0) {
    while (currentRow.length < 7) {
      currentRow.push(null);
    }
    weeks.push(currentRow);
  }

  return weeks;
}

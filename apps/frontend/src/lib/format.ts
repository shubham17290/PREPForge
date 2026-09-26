// Formatting utilities — dates, numbers, text.
//
// Design notes:
// - All formatters accept `null`/`undefined` and return a safe fallback
//   instead of throwing. UI never shows "Invalid Date" or "NaN".
// - Uses `Intl.*` (browser-native) — no external date/number libs.
// - Locale is a module-level constant so all formatters stay consistent.

// -----------------------------------------------------------------------------
// Constants
// -----------------------------------------------------------------------------

const LOCALE = "en-IN";
const FALLBACK = "—"; // em-dash

// -----------------------------------------------------------------------------
// Dates
// -----------------------------------------------------------------------------

type DateInput = Date | string | number | null | undefined;

function toDate(input: DateInput): Date | null {
  if (input === null || input === undefined || input === "") return null;
  const date = input instanceof Date ? input : new Date(input);
  return Number.isNaN(date.getTime()) ? null : date;
}

/**
 * Formats a date as a short, readable date. e.g. `"12 Jan 2025"`.
 * @returns `"—"` for null / invalid input.
 */
export function formatDate(input: DateInput): string {
  const date = toDate(input);
  if (!date) return FALLBACK;
  return new Intl.DateTimeFormat(LOCALE, {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(date);
}

/**
 * Formats a date with time. e.g. `"12 Jan 2025, 3:45 PM"`.
 */
export function formatDateTime(input: DateInput): string {
  const date = toDate(input);
  if (!date) return FALLBACK;
  return new Intl.DateTimeFormat(LOCALE, {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(date);
}

/**
 * Formats a date as relative time. e.g. `"2 hours ago"`, `"in 3 days"`.
 */
export function formatRelative(input: DateInput): string {
  const date = toDate(input);
  if (!date) return FALLBACK;

  const diffMs = date.getTime() - Date.now();
  const diffSec = Math.round(diffMs / 1000);
  const absSec = Math.abs(diffSec);

  const rtf = new Intl.RelativeTimeFormat(LOCALE, { numeric: "auto" });

  if (absSec < 60) return rtf.format(diffSec, "second");
  if (absSec < 3600) return rtf.format(Math.round(diffSec / 60), "minute");
  if (absSec < 86400) return rtf.format(Math.round(diffSec / 3600), "hour");
  if (absSec < 604800) return rtf.format(Math.round(diffSec / 86400), "day");
  if (absSec < 2629800) return rtf.format(Math.round(diffSec / 604800), "week");
  if (absSec < 31557600)
    return rtf.format(Math.round(diffSec / 2629800), "month");
  return rtf.format(Math.round(diffSec / 31557600), "year");
}

// -----------------------------------------------------------------------------
// Numbers
// -----------------------------------------------------------------------------

type NumberInput = number | string | null | undefined;

function toNumber(input: NumberInput): number | null {
  if (input === null || input === undefined || input === "") return null;
  const num = typeof input === "number" ? input : Number(input);
  return Number.isFinite(num) ? num : null;
}

/**
 * Formats an integer with locale-aware thousands separators.
 * e.g. `1248` → `"1,248"`.
 */
export function formatNumber(input: NumberInput): string {
  const num = toNumber(input);
  if (num === null) return FALLBACK;
  return new Intl.NumberFormat(LOCALE).format(num);
}

/**
 * Formats a number as a percentage. Pass the raw value (e.g. `72.5`)
 * — this function multiplies by 100 only if `isRatio` is true.
 *
 * @example
 * formatPercent(72.5)          // "72.5%"
 * formatPercent(0.725, true)   // "72.5%"
 */
export function formatPercent(input: NumberInput, isRatio = false): string {
  const num = toNumber(input);
  if (num === null) return FALLBACK;
  const value = isRatio ? num : num / 100;
  return new Intl.NumberFormat(LOCALE, {
    style: "percent",
    maximumFractionDigits: 1,
  }).format(value);
}

/**
 * Formats a duration in seconds as `"1h 23m"` / `"5m 12s"` / `"45s"`.
 * Useful for practice-session timers.
 */
export function formatDuration(secondsInput: NumberInput): string {
  const seconds = toNumber(secondsInput);
  if (seconds === null || seconds < 0) return FALLBACK;
  const total = Math.floor(seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;

  if (h > 0) return `${h}h ${m}m`;
  if (m > 0) return `${m}m ${s}s`;
  return `${s}s`;
}

/**
 * Formats an accuracy/score with a fixed precision and optional suffix.
 * @example formatScore(78.456)  // "78.5%"
 */
export function formatScore(input: NumberInput, digits = 1): string {
  const num = toNumber(input);
  if (num === null) return FALLBACK;
  return `${num.toFixed(digits)}%`;
}

// -----------------------------------------------------------------------------
// Text
// -----------------------------------------------------------------------------

/**
 * Truncates a string to `max` characters, adding an ellipsis if needed.
 */
export function truncate(input: string, max: number): string {
  if (input.length <= max) return input;
  return `${input.slice(0, Math.max(0, max - 1)).trimEnd()}…`;
}

/**
 * Returns initials from a full name — max 2 characters.
 * @example initials("Ada Lovelace")  // "AL"
 */
export function initials(name: string | null | undefined): string {
  if (!name) return "?";
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return (parts[0]![0]! + parts[parts.length - 1]![0]!).toUpperCase();
}

/**
 * Formats a full name for display — title-cases each word.
 * Useful when the backend returns names in mixed case.
 */
export function formatName(name: string | null | undefined): string {
  if (!name) return FALLBACK;
  return name
    .trim()
    .split(/\s+/)
    .map((word) =>
      word.length > 0
        ? word[0]!.toUpperCase() + word.slice(1).toLowerCase()
        : word,
    )
    .join(" ");
}

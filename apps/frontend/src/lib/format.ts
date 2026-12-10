// Canonical formatting utilities — single source of truth for dates, numbers,
// durations, exam clocks, and marks.
//
// Invariants:
// - Every formatter accepts `null` / `undefined` / invalid input and returns a
//   safe fallback (`"—"` or `"0"` for marks) — never throws `RangeError` or
//   renders `"Invalid Date"` / `"NaN"`.
// - Fixed `"en-IN"` locale everywhere so server and client output match and
//   date/number conventions stay consistent across users.
// - Ratio-based helpers (`formatAccuracy`, `formatRatioPercent`) are explicitly
//   named separately from raw-percent helpers (`formatPercent`) so 0.72 vs 72
//   can never be mixed up accidentally.

const LOCALE = "en-IN";
const FALLBACK = "—";

export type DateInput = Date | string | number | null | undefined;
export type NumberInput = number | string | null | undefined;

function toDate(input: DateInput): Date | null {
  if (input === null || input === undefined || input === "") return null;
  const date = input instanceof Date ? input : new Date(input);
  return Number.isNaN(date.getTime()) ? null : date;
}

function toFiniteNumber(input: NumberInput): number | null {
  if (input === null || input === undefined || input === "") return null;
  if (typeof input === "string" && input.trim() === "") return null;
  const num = typeof input === "number" ? input : Number(input);
  return Number.isFinite(num) ? num : null;
}

// ─── Dates ──────────────────────────────────────────────────────────────────

/** `"12 Jan 2025"` — returns `"—"` for null / invalid input. */
export function formatDate(input: DateInput): string {
  const date = toDate(input);
  if (!date) return FALLBACK;
  return new Intl.DateTimeFormat(LOCALE, {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(date);
}

/** `"12 Jan 2025, 3:45 pm"` — returns `"—"` for null / invalid input. */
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

/** Relative time such as `"2 hours ago"` / `"in 3 days"`. */
export function formatRelative(input: DateInput, now = Date.now()): string {
  const date = toDate(input);
  if (!date) return FALLBACK;
  const diffSec = Math.round((date.getTime() - now) / 1000);
  const absSec = Math.abs(diffSec);
  const rtf = new Intl.RelativeTimeFormat(LOCALE, { numeric: "auto" });
  if (absSec < 60) return rtf.format(diffSec, "second");
  if (absSec < 3600) return rtf.format(Math.round(diffSec / 60), "minute");
  if (absSec < 86400) return rtf.format(Math.round(diffSec / 3600), "hour");
  if (absSec < 604800) return rtf.format(Math.round(diffSec / 86400), "day");
  if (absSec < 2629800) return rtf.format(Math.round(diffSec / 604800), "week");
  if (absSec < 31557600) return rtf.format(Math.round(diffSec / 2629800), "month");
  return rtf.format(Math.round(diffSec / 31557600), "year");
}

// ─── Numbers, accuracy & marks ──────────────────────────────────────────────

export function formatNumber(input: NumberInput): string {
  const num = toFiniteNumber(input);
  return num === null ? FALLBACK : new Intl.NumberFormat(LOCALE).format(num);
}

/** Accuracy from a 0..1 ratio (`0.725` → `"73%"`). Used across analytics/dashboard/history. */
export function formatAccuracy(value: NumberInput): string {
  const num = toFiniteNumber(value);
  if (num === null) return FALLBACK;
  const clamped = Math.min(1, Math.max(0, num));
  return `${Math.round(clamped * 100)}%`;
}

/** Raw percentage value (`72.5` → `"72.5%"`); pass `isRatio = true` for `0.725`. */
export function formatPercent(input: NumberInput, isRatio = false): string {
  const num = toFiniteNumber(input);
  if (num === null) return FALLBACK;
  const ratio = isRatio ? num : num / 100;
  return new Intl.NumberFormat(LOCALE, {
    style: "percent",
    maximumFractionDigits: 1,
  }).format(ratio);
}

/** Alias with an explicit ratio name for new call sites. */
export function formatRatioPercent(ratio: NumberInput): string {
  return formatPercent(ratio, true);
}

export function formatScore(input: NumberInput, digits = 1): string {
  const num = toFiniteNumber(input);
  return num === null ? FALLBACK : `${num.toFixed(digits)}%`;
}

/** Marks to at most 2 display decimals without hiding 1/3 (`0.33`) penalties; net sign preserved. */
export function formatMarks(value: NumberInput): string {
  const num = toFiniteNumber(value);
  if (num === null) return "0";
  const rounded = Math.round((num + Number.EPSILON) * 100) / 100;
  const normalized = Object.is(rounded, -0) ? 0 : rounded;
  return Number.isInteger(normalized)
    ? String(normalized)
    : normalized.toFixed(2).replace(/0$/, "");
}

// ─── Durations & exam clock ─────────────────────────────────────────────────

/** Average time per question: `90` → `"1m 30s"`, `45` → `"45s"`. */
export function formatSeconds(totalSeconds: NumberInput): string {
  const num = toFiniteNumber(totalSeconds);
  if (num === null) return FALLBACK;
  const safe = Math.max(0, Math.floor(num));
  const minutes = Math.floor(safe / 60);
  const seconds = safe % 60;
  return minutes > 0 ? `${minutes}m ${seconds.toString().padStart(2, "0")}s` : `${seconds}s`;
}

/** Exam countdown clock: `MM:SS` (or `H:MM:SS` past an hour). */
export function formatClock(totalSeconds: NumberInput): string {
  const num = toFiniteNumber(totalSeconds);
  const safe = Math.max(0, Math.floor(num ?? 0));
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const seconds = safe % 60;
  const mm = minutes.toString().padStart(2, "0");
  const ss = seconds.toString().padStart(2, "0");
  return hours > 0 ? `${hours}:${mm}:${ss}` : `${mm}:${ss}`;
}

/** Compact duration: `"1h 23m"` / `"5m 12s"` / `"45s"`. */
export function formatDuration(secondsInput: NumberInput): string {
  const seconds = toFiniteNumber(secondsInput);
  if (seconds === null || seconds < 0) return FALLBACK;
  const total = Math.floor(seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) return `${h}h ${m}m`;
  if (m > 0) return `${m}m ${s}s`;
  return `${s}s`;
}

// ─── Text ───────────────────────────────────────────────────────────────────

export function truncate(input: string, max: number): string {
  if (input.length <= max) return input;
  return `${input.slice(0, Math.max(0, max - 1)).trimEnd()}…`;
}

export function initials(name: string | null | undefined): string {
  if (!name) return "?";
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return (parts[0]![0]! + parts[parts.length - 1]![0]!).toUpperCase();
}

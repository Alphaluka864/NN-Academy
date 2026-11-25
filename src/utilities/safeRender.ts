/**
 * Frontend Security & Safe Output Helpers (Document 12 Section 31 & Document 11)
 * Prevents XSS, unsafe protocol links, and hidden non-finite numeric corruption.
 */

const UNSAFE_HTML_TAG_PATTERN = /<\/?(script|iframe|object|embed|style|link|meta|svg|form)[^>]*>/gi;
const CONTROL_CHAR_PATTERN = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;

export function sanitizeTextDisplay(raw: unknown, maxLength = 8000): string {
  if (raw === null || raw === undefined) return '';
  const text = String(raw)
    .replace(CONTROL_CHAR_PATTERN, '')
    .replace(UNSAFE_HTML_TAG_PATTERN, '')
    .trim();
  if (text.length <= maxLength) return text;
  return `${text.slice(0, maxLength)}…`;
}

export function isSafeExternalUrl(rawUrl: string): boolean {
  const trimmed = rawUrl.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('/')) {
    return !trimmed.startsWith('//');
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function formatNumericPrecision(value: number, decimals = 4): string {
  if (Number.isNaN(value)) return 'NaN (Non-finite)';
  if (!Number.isFinite(value)) return value > 0 ? '+Infinity (Overflow)' : '-Infinity (Underflow)';
  return value.toFixed(decimals);
}

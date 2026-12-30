/**
 * Formats a news publish timestamp into YYYY-MM-DD.
 * yahoo-finance2 v3 returns providerPublishTime as a Date object, while older
 * APIs return Unix timestamps in seconds (~1e9) or milliseconds (~1e12).
 */
export function formatNewsDate(value: unknown, fallback: Date = new Date()): string {
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return value.toISOString().split('T')[0];
  }
  if (typeof value === 'number' && Number.isFinite(value)) {
    const ms = value < 1e12 ? value * 1000 : value;
    const parsed = new Date(ms);
    if (!Number.isNaN(parsed.getTime())) {
      return parsed.toISOString().split('T')[0];
    }
  }
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = new Date(value);
    if (!Number.isNaN(parsed.getTime())) {
      return parsed.toISOString().split('T')[0];
    }
  }
  return fallback.toISOString().split('T')[0];
}

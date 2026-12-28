/**
 * Single clock source for the domain. Fixed at Monday 2027-01-11 08:00 UTC
 * so scheduled runs, 14-day windows, and tests are reproducible.
 */

export const DEFAULT_TODAY = "2027-01-11";
export const DEFAULT_NOW_ISO = "2027-01-11T08:00:00.000Z";

export interface Clock {
  /** Current ISO-8601 timestamp. */
  nowIso(): string;
  /** Current calendar date YYYY-MM-DD (UTC). */
  today(): string;
}

export function createFixedClock(nowIsoValue: string = DEFAULT_NOW_ISO): Clock {
  const datePart = nowIsoValue.slice(0, 10);
  let tick = 0;
  return {
    nowIso() {
      const baseMs = Date.parse(nowIsoValue);
      const currentMs = Number.isNaN(baseMs) ? Date.parse(DEFAULT_NOW_ISO) : baseMs + tick * 1000;
      tick += 1;
      return new Date(currentMs).toISOString();
    },
    today() {
      return datePart;
    },
  };
}

export const defaultClock: Clock = {
  nowIso: () => DEFAULT_NOW_ISO,
  today: () => DEFAULT_TODAY,
};

/** Adds whole days to a YYYY-MM-DD date string in UTC. */
export function addDays(isoDate: string, days: number): string {
  const [y, m, d] = isoDate.split("-").map(Number);
  const dt = new Date(Date.UTC(y ?? 2027, (m ?? 1) - 1, (d ?? 1) + days));
  return dt.toISOString().slice(0, 10);
}

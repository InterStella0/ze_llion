/** A day runs from midnight to midnight in UTC+8 (owner, 2026-11-24): the daily dive's, and the day's map. */
const DAY_OFFSET_MS = 8 * 60 * 60 * 1000;
/** The day of daily dive #1. */
const FIRST_DAY = "2026-11-24";

export const DAY_MS = 86_400_000;
export const dayOf = (time = Date.now()) => new Date(time + DAY_OFFSET_MS).toISOString().slice(0, 10);
export const numberOf = (day: string) => Math.round((Date.parse(day) - Date.parse(FIRST_DAY)) / DAY_MS) + 1;

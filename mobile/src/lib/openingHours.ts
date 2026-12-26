import type { OpeningHourDto } from '@foodmap/shared-types';

/**
 * Hours text for one day, one entry per line — `["08:00 - 22:00"]`, or two
 * entries for a split shift. Same rules as web's `getDayHoursLines`
 * (web/src/lib/opening-hours-display.ts); `openTime`/`closeTime` are null on
 * closed and 24h days, so those must be handled before formatting a range.
 */
export function getDayHoursLines(hour: OpeningHourDto, closedLabel: string, open24hLabel: string): string[] {
  if (hour.isClosed) return [closedLabel];
  if (hour.isOpen24h) return [open24hLabel];
  const lines: string[] = [];
  if (hour.openTime && hour.closeTime) lines.push(`${hour.openTime} - ${hour.closeTime}`);
  if (hour.openTime2 && hour.closeTime2) lines.push(`${hour.openTime2} - ${hour.closeTime2}`);
  return lines.length > 0 ? lines : ['—'];
}

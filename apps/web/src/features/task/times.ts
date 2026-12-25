import { addDays, type LocalDate, localDate, localTime, zonedInstant } from '@life/contract';

/**
 * The instant of a day and a clock time as typed. `recorded` is what the fields were filled from: while they still say
 * the same, it is kept with its seconds, so correcting one end of a session does not move the other.
 */
export function instantOf(day: LocalDate, time: string, timeZone: string, recorded?: string | null): number {
  if (recorded) {
    const instant = Date.parse(recorded);
    if (localDate(instant, timeZone) === day && localTime(instant, timeZone) === time) return instant;
  }
  return zonedInstant(day, time, timeZone);
}

/** The day a session ends when only clock times are given: an end before the start is after midnight. */
export const endDayOf = (day: LocalDate, from: string, to: string): LocalDate => (to < from ? addDays(day, 1) : day);

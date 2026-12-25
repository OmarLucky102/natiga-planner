import { addDays, dayStart, type LocalDate } from '@life/contract';

export interface Span {
  start: number;
  end: number;
}

/** The local days from `from` to `to`, each with the instants it covers (23 to 25 hours long). */
export class DayIndex {
  readonly days: { date: LocalDate; span: Span }[] = [];
  private readonly positions = new Map<LocalDate, number>();

  constructor(from: LocalDate, to: LocalDate, readonly timeZone: string) {
    let start = dayStart(from, timeZone);
    for (let date = from; date <= to; date = addDays(date, 1)) {
      const end = dayStart(addDays(date, 1), timeZone);
      this.positions.set(date, this.days.length);
      this.days.push({ date, span: { start, end } });
      start = end;
    }
  }

  get span(): Span {
    return { start: this.days[0]?.span.start ?? 0, end: this.days.at(-1)?.span.end ?? 0 };
  }

  /** The day an instant falls on, or undefined outside the range. */
  dateOf(instant: Date | number): LocalDate | undefined {
    const at = Number(instant);
    const { start, end } = this.span;
    if (at < start || at >= end) return undefined;
    let low = 0;
    let high = this.days.length - 1;
    while (low < high) {
      const middle = (low + high + 1) >> 1;
      if (this.days[middle]!.span.start <= at) low = middle;
      else high = middle - 1;
    }
    return this.days[low]!.date;
  }

  /** Cuts a span at every local midnight it crosses, dropping what lies outside the range. */
  split(span: Span): { date: LocalDate; start: number; end: number }[] {
    const range = this.span;
    const start = Math.max(span.start, range.start);
    const end = Math.min(span.end, range.end);
    const first = this.dateOf(start);
    if (start >= end || !first) return [];
    const parts: { date: LocalDate; start: number; end: number }[] = [];
    for (let i = this.positions.get(first)!; i < this.days.length; i++) {
      const day = this.days[i]!;
      if (day.span.start >= end) break;
      parts.push({ date: day.date, start: Math.max(start, day.span.start), end: Math.min(end, day.span.end) });
    }
    return parts;
  }
}

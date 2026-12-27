import type { DayScore, LocalDate, WeekSheet } from '@life/contract';

/** From the best down. `from` is the least percentage that earns it. */
const GRADES = [
  { from: 100, letter: 'A+', word: 'best' },
  { from: 85, letter: 'A', word: 'great' },
  { from: 70, letter: 'B', word: 'good' },
  { from: 50, letter: 'C', word: 'fair' },
  { from: 0, letter: 'D', word: 'low' },
] as const;

/** Extra tasks make up for missed ones, but never give more than the whole. A day of only extra ones is a whole one. */
export const percentOf = ({ planned, done, extra }: DayScore) => (planned === 0 ? 100 : Math.min(100, ((done + extra) / planned) * 100));

export function gradeOf(score: DayScore) {
  const percent = percentOf(score);
  return GRADES.find(({ from }) => percent >= from) ?? GRADES[4];
}

/** A day is graded when it is over, or as soon as nothing is left in it. */
export const isGraded = (score: DayScore, date: LocalDate, today: LocalDate) => date < today || score.done >= score.planned;

export const weekScore = (days: WeekSheet['days']): DayScore =>
  days.reduce(
    (sum, { score }) => (score ? { planned: sum.planned + score.planned, done: sum.done + score.done, extra: sum.extra + score.extra } : sum),
    { planned: 0, done: 0, extra: 0 },
  );

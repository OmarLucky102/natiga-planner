import { type LocalDate, localDate, type Task } from '@life/contract';
import { useMe, useToday } from '@/app/session';
import { useApi } from '@/lib/data';

/** The past days that a task was moved away from today. Putting it back there is the only way to a past day. */
export function useReturnDays(task: Task | undefined): LocalDate[] {
  const { timeZone } = useMe();
  const today = useToday();
  const { data } = useApi('getTask', { params: { id: task?.id ?? '' } }, { enabled: task !== undefined && task.postponedCount > 0 });
  if (!task || data?.id !== task.id) return [];
  return data.postponements
    .filter(({ createdAt }) => localDate(Date.parse(createdAt), timeZone) === today)
    .map(({ fromDate }) => fromDate);
}

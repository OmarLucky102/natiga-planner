import { startOfWeek, zLocalDate } from '@life/contract';
import { Navigate, useParams } from 'react-router';
import { useMe, useToday } from '@/app/session';
import { WeekBoard } from './WeekBoard';
import { WeekTitle } from './WeekTitle';

export default function WeekPage() {
  const { date } = useParams();
  const today = useToday();
  const { weekStart } = useMe();
  if (date !== undefined && !zLocalDate.safeParse(date).success) return <Navigate to="/week" replace />;
  const start = startOfWeek(date ?? today, weekStart);

  return (
    <>
      <WeekTitle start={start} view="board" />
      <WeekBoard start={start} />
    </>
  );
}

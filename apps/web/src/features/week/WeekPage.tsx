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
    // Seven columns and a list beside them need more room than the other screens have.
    <div className="xl:mx-[calc(50%-min(50vw,48rem)+2rem)]">
      <WeekTitle start={start} view="board" />
      <WeekBoard start={start} />
    </div>
  );
}

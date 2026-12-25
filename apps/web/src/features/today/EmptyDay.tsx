import { Link } from 'react-router';
import { useText } from '@/i18n';
import { useApi } from '@/lib/data';
import { buttonStyle } from '@/ui/Button';
import { EmptyNote } from '@/ui/EmptyNote';
import { Placeholder } from '@/ui/Placeholder';

/** Nothing for today: on a new account it shows where to begin, later it leads to the week. */
export function EmptyDay() {
  const { t } = useText('today');
  const projects = useApi('listProjects', {});
  if (projects.isPending) return <Placeholder lines={1} />;

  const firstRun = projects.data?.every((project) => project.isInbox && project.totalTasks === 0) ?? false;
  const [text, place] = firstRun ? (['firstRun', '/projects'] as const) : (['free', '/week'] as const);
  return (
    <EmptyNote action={<Link to={place} className={buttonStyle()}>{t(`${text}.action`)}</Link>}>{t(`${text}.text`)}</EmptyNote>
  );
}

import clsx from 'clsx';
import { Link, type To } from 'react-router';

interface ViewsProps {
  label: string;
  views: { name: string; to: To; current: boolean }[];
}

/** Ways to look at the same thing, one press apart. */
export function Views({ label, views }: ViewsProps) {
  return (
    <nav aria-label={label} className="inline-flex rounded-control border border-line bg-sheet p-0.5">
      {views.map(({ name, to, current }) => (
        <Link
          key={name}
          to={to}
          aria-current={current ? 'page' : undefined}
          className={clsx(
            'relative inline-flex h-10 items-center rounded-[6px] px-3 text-sm font-medium transition-colors md:h-8',
            current ? 'font-semibold text-pen' : 'text-soft hover:text-ink',
          )}
        >
          {current && <span aria-hidden className="absolute inset-0 rounded-[6px] bg-pen/12 [view-transition-name:view]" />}
          {name}
        </Link>
      ))}
    </nav>
  );
}

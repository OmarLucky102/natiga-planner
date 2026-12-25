import { useText } from '@/i18n';
import { useApi } from '@/lib/data';
import { Select } from '@/ui/Field';
import type { YearFilter } from './useYearAddress';

const KINDS = ['project', 'course'] as const;

export function Filters({ filter, onChoose }: { filter: YearFilter; onChoose: (filter: YearFilter) => void }) {
  const { t } = useText('year');
  const projects = useApi('listProjects', {}).data ?? [];
  const chosen = filter.projectId ? 'one' : (filter.kind ?? 'all');

  return (
    <div role="group" aria-label={t('filter.label')} className="flex flex-wrap items-center gap-2">
      {(['all', ...KINDS] as const).map((name) => (
        <button
          key={name}
          type="button"
          aria-pressed={chosen === name}
          onClick={() => onChoose(name === 'all' ? {} : { kind: name })}
          className="h-11 rounded-control border border-line px-3 text-sm font-medium transition-colors hover:bg-sunk aria-pressed:border-pen-fill aria-pressed:bg-pen-fill aria-pressed:text-on-pen md:h-9"
        >
          {t(`filter.${name}`)}
        </button>
      ))}
      <div className="min-w-44 flex-1 sm:max-w-64">
        <Select
          aria-label={t('filter.one')}
          value={projects.some(({ id }) => id === filter.projectId) ? filter.projectId : ''}
          onChange={({ target }) => onChoose(target.value ? { projectId: target.value } : {})}
        >
          <option value="">{t('filter.one')}</option>
          {KINDS.map((kind) => {
            const own = projects.filter((project) => project.kind === kind);
            return own.length > 0 && (
              <optgroup key={kind} label={t(`filter.${kind}`)}>
                {own.map((project) => <option key={project.id} value={project.id}>{project.name}</option>)}
              </optgroup>
            );
          })}
        </Select>
      </div>
    </div>
  );
}

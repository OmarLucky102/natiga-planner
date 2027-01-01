import type { ProjectRef } from '@life/contract';
import { type ReactElement, type RefObject, useState } from 'react';
import { useText } from '@/i18n';
import { useApi } from '@/lib/data';
import { errorText } from '@/ui/errorText';
import { Menu, MenuChoice, MenuItem } from '@/ui/Menu';
import { AreaSquare } from '@/ui/ProjectMark';

export type ProjectChoice = Pick<ProjectRef, 'id' | 'name' | 'color'>;

interface ProjectMenuProps {
  trigger: ReactElement;
  chosen?: ProjectChoice;
  onPick: (project: ProjectChoice) => void;
  /** Gets the focus back after picking, so Enter adds the task. */
  returnFocus: RefObject<HTMLInputElement | null>;
}

/** The active projects and courses, to choose where a new task goes. They are asked for when it is first opened. */
export function ProjectMenu({ trigger, chosen, onPick, returnFocus }: ProjectMenuProps) {
  const { t } = useText();
  const [opened, setOpened] = useState(false);
  const projects = useApi('listProjects', { query: { status: 'active' } }, { enabled: opened });
  return (
    <Menu
      align="start"
      returnFocus={returnFocus}
      onOpenChange={(open) => {
        if (!open) return;
        setOpened(true);
        if (projects.error) void projects.refetch();
      }}
      trigger={trigger}
    >
      {projects.data?.map((project) => (
        <MenuChoice key={project.id} checked={project.id === chosen?.id} onSelect={() => onPick(project)}>
          <AreaSquare color={project.color} />
          <bdi className="truncate">{project.name}</bdi>
        </MenuChoice>
      ))}
      {!projects.data && <MenuItem disabled>{projects.error ? errorText(projects.error) : t('loading')}</MenuItem>}
    </Menu>
  );
}

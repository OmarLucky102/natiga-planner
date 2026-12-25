import type { TaskDetail } from '@life/contract';
import { useQueryClient } from '@tanstack/react-query';
import { useAction } from '@/lib/data';

/** Edits the task's own fields, one request after another, so the last edit wins. */
export function useChangeTask(id: string) {
  const client = useQueryClient();
  return useAction('updateTask', {
    scope: { id: `task ${id}` },
    // Kept here as well as loaded again: when only the loading fails, the old value must not come back.
    onSuccess: (task, { body }) =>
      client.setQueryData<TaskDetail>(
        ['getTask', { params: { id } }],
        (loaded) => loaded && { ...loaded, ...task, note: body.note === undefined ? loaded.note : body.note },
      ),
  });
}

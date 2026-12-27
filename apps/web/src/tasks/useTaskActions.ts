import type { Label, LocalDate, Priority, Repeat, Task } from '@life/contract';
import { notifyManager } from '@tanstack/react-query';
import { useText } from '@/i18n';
import type { ApiFailure } from '@/lib/api';
import { useAction } from '@/lib/data';
import { play } from '@/lib/sounds';
import { errorText } from '@/ui/errorText';
import { useToast } from '@/ui/Toasts';
import { asShown, guess } from './guesses';
import { useDayName } from './useDayName';
import { useRepeatText } from './useRepeatText';

/** The most tasks that one `moveTasks` request takes. */
const MOVE_LIMIT = 200;

// Shared by every row, because a moved task is drawn again as a new row under its new day.
/** One request after another, so that quick presses arrive in the order they were made. */
const scope = { id: 'tasks' };
/** How often each task was postponed by the last answer, while moves are under way: the loaded tasks are behind then. */
const postponed = { moves: 0, counts: new Map<string, number>() };
/** The moves of each task that still hold, in order. Taking one back takes back the later ones too. */
const standing = new Map<string, symbol[]>();

/** What a mutation got from its `onMutate`: how to take the guess back. */
const takeBack = (made: unknown) => {
  if (typeof made === 'function') made();
};

/**
 * Everything that can be done to a task from any screen. Each action shows its result at once, and resolves to
 * true when the server accepted it and the screens are fresh. When it is refused, the task goes back to how it was,
 * a toast says why, and the action resolves to false. None of them rejects.
 */
export function useTaskActions() {
  const { t } = useText();
  const toast = useToast();
  const dayName = useDayName();
  const repeatText = useRepeatText();

  const ending = {
    scope,
    onError: (failure: ApiFailure, _input: unknown, made: unknown) => {
      takeBack(made);
      toast({ text: errorText(failure) });
    },
    // Behind the fresh data in the same queue, or the old state would show between the two.
    onSettled: (_data: unknown, _failure: unknown, _input: unknown, made: unknown) => notifyManager.schedule(() => takeBack(made)),
  };
  type OneTask = { params: { id: string } };

  const starting = useAction('startTask', { ...ending, onMutate: ({ params }: OneTask) => guess([params.id], { status: 'running' }) });
  const stopping = useAction('stopTask', { ...ending, onMutate: ({ params }: OneTask) => guess([params.id], { status: 'paused' }) });
  const reopening = useAction('reopenTask', { ...ending, onMutate: ({ params }: OneTask) => guess([params.id], { status: 'open' }) });
  const finishing = useAction('completeTask', {
    ...ending,
    onMutate: ({ params }: OneTask) => guess([params.id], { status: 'done' }),
    onSuccess: (task) => toast({ text: t('finished', { title: task.title }), action: { label: t('undo'), run: () => void reopen(task) } }),
  });
  const moving = useAction('moveTasks', {
    ...ending,
    onMutate: ({ body }) => guess(body.taskIds, { plannedDate: body.toDate }),
  });
  const removing = useAction('deleteTask', ending);
  const prioritizing = useAction('updateTask', {
    ...ending,
    onMutate: ({ params, body }) => guess([params.id], { priority: body.priority }),
  });
  const labelling = useAction('updateTask', ending);
  const repeating = useAction('updateTask', {
    ...ending,
    onSuccess: ({ repeat, plannedDate }) => {
      const text = !repeat ? t('repeat.stopped') : t('repeat.set', { rule: repeatText(repeat), day: plannedDate ? dayName(plannedDate) : t('noDay') });
      toast({ text });
    },
  });
  const skipping = useAction('skipTask', ending);

  const one = (task: Task): OneTask => ({ params: { id: task.id } });
  const start = (task: Task) => worked(starting.mutateAsync(one(task)));
  const stop = (task: Task) => worked(stopping.mutateAsync(one(task)));
  const complete = (task: Task) => {
    // With the check mark, which does not wait for the server either.
    play('done');
    return worked(finishing.mutateAsync(one(task)));
  };
  const reopen = (task: Task) => worked(reopening.mutateAsync(one(task)));
  const remove = (task: Task) => worked(removing.mutateAsync(one(task)));

  const prioritize = (task: Task, priority: Priority) => worked(prioritizing.mutateAsync({ ...one(task), body: { priority } }));
  /** Gives a task exactly these labels. */
  async function label(task: Task, labels: Label[]): Promise<boolean> {
    // The request carries only ids, so the guess is made here.
    const back = guess([task.id], { labels });
    const done = await worked(labelling.mutateAsync({ ...one(task), body: { labelIds: labels.map(({ id }) => id) } }));
    notifyManager.schedule(back);
    return done;
  }

  const setRepeat = (task: Task, repeat: Repeat | null) => worked(repeating.mutateAsync({ ...one(task), body: { repeat } }));

  /** Moves a repeating task to its next day. */
  async function skip(task: Task): Promise<boolean> {
    try {
      const { plannedDate } = await skipping.mutateAsync(one(task));
      const action = { label: t('undo'), run: () => void send([task], task.plannedDate, true) };
      toast({ text: t('movedTo', { count: 1, day: plannedDate ? dayName(plannedDate) : t('noDay') }), action });
      return true;
    } catch {
      return false;
    }
  }

  /** Resolves to the tasks whose move took a postponement back, or to undefined when the server refused. */
  async function send(tasks: Task[], toDate: LocalDate | null, undo?: true): Promise<Set<string> | undefined> {
    const { counts } = postponed;
    const tookBack = new Set<string>();
    for (const task of tasks) if (!counts.has(task.id)) counts.set(task.id, task.postponedCount);
    postponed.moves++;
    try {
      for (let from = 0; from < tasks.length; from += MOVE_LIMIT) {
        const taskIds = tasks.slice(from, from + MOVE_LIMIT).map((task) => task.id);
        for (const { id, postponedCount } of await moving.mutateAsync({ body: { taskIds, toDate, undo } })) {
          if (postponedCount < (counts.get(id) ?? 0)) tookBack.add(id);
          counts.set(id, postponedCount);
        }
      }
      return tookBack;
    } catch {
      return undefined;
    } finally {
      if (--postponed.moves === 0) counts.clear();
    }
  }

  /** Plans tasks for a day, or takes them off the calendar with null. Undo returns each to the day it came from. */
  async function move(tasks: Task[], toDate: LocalDate | null): Promise<boolean> {
    const moved = tasks.map(asShown).filter((task) => task.status !== 'done' && task.plannedDate !== toDate);
    if (moved.length === 0) return true;
    const thisMove = Symbol();
    for (const { id } of moved) standing.set(id, [...(standing.get(id) ?? []), thisMove]);
    const tookBack = await send(moved, toDate);
    if (!tookBack) {
      for (const { id } of moved) standing.set(id, (standing.get(id) ?? []).filter((move) => move !== thisMove));
      return false;
    }
    const undo = async () => {
      const holding = moved.filter(({ id }) => {
        const moves = standing.get(id) ?? [];
        const at = moves.indexOf(thisMove);
        if (at >= 0) standing.set(id, moves.slice(0, at));
        return at >= 0;
      });
      for (const from of new Set(holding.map((task) => task.plannedDate))) {
        const back = holding.filter((task) => task.plannedDate === from);
        await send(back.filter((task) => !tookBack.has(task.id)), from, true);
        // Their postponement is true and has to be written again, which only a plain move does.
        await send(back.filter((task) => tookBack.has(task.id)), from);
      }
    };
    toast({
      text: t('movedTo', { count: moved.length, day: toDate === null ? t('noDay') : dayName(toDate) }),
      action: { label: t('undo'), run: () => void undo() },
    });
    return true;
  }

  return { start, stop, complete, reopen, move, remove, prioritize, label, setRepeat, skip };
}

const worked = (request: Promise<unknown>) => request.then(() => true, () => false);

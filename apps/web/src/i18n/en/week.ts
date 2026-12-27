export default {
  range: '{{from}} to {{to}}',
  move: 'Move between weeks',
  views: 'How to see the week',
  view: { board: 'Plan', sheet: 'Paper' },
  previous: 'The week before',
  next: 'The week after',
  thisWeek: 'This week',
  days: 'Days of the week',

  total_zero: 'Nothing is planned for this week.',
  total_one: '{{done}} of the one planned task finished.',
  total_other: '{{done}} of {{count}} planned tasks finished.',
  startPlanning: 'Add a task to any day, or take one from the tasks without a day.',

  planned_one: '1 planned',
  planned_other: '{{count}} planned',
  finished_one: '1 finished',
  finished_other: '{{count}} finished',
  missed: 'Nothing done',

  tasksOf: 'Tasks: {{day}}',
  expectedOn: 'Repeating tasks to come: {{day}}',
  addTask: 'Add task',
  addTaskTo: 'Add task: {{day}}',

  unplanned: {
    title: 'Tasks without a day',
    show: 'Show tasks',
    from: 'Project or course',
    empty: 'Every open task in “\u2068{{name}}\u2069” has a day, or there are none. Choose another project or course.',
    addToDay: 'Put “{{title}}” on a day',
  },

  drag: {
    kind: 'movable task',
    handle: 'Move “{{title}}” with the arrow keys',
    how: 'Press Space to pick the task up, use the arrow keys to go from day to day, and press Space again to put it down. Escape cancels.',
    picked: 'Picked up “{{title}}”.',
    over: '“{{title}}” is over: {{day}}.',
    nowhere: '“{{title}}” is not over a day that can take it.',
    dropped: 'Put “{{title}}” down on: {{day}}.',
    cancelled: 'Move cancelled. “{{title}}” is where it was.',
  },
};

export default {
  dayOfYear: 'Day {{day}} of {{days}}',

  tasks: 'Today’s tasks',
  finishedOf: '{{done}} of {{total}} finished',
  late: 'Late',
  moveAll: 'Move all to today',

  order: {
    handle: 'Reorder “{{title}}” with the arrow keys',
    how: 'Press Space to pick the task up, use the arrow keys to move it up or down, and press Space again to put it down. Escape cancels.',
    over: '“{{title}}” is number {{place}} of {{count}}.',
    dropped: 'Put “{{title}}” down as number {{place}} of {{count}}.',
  },

  firstRun: {
    text: 'Everything starts here. Write your first task above and press Enter, or add a project or a course and split it into tasks.',
    action: 'Add a project or course',
  },
  free: {
    text: 'No tasks for today. Write one above, or spread your tasks over the week.',
    action: 'Plan the week',
  },

  attention: {
    title: 'Worth a look',
    longRunning: '{{name}} has been running for {{time}}. Did you forget to stop it?',
    stopAt: 'Say when you stopped',
    postponed_one: '{{name}} was postponed once.',
    postponed_other: '{{name}} was postponed {{count}} times.',
    idle_one: 'Nothing done on {{name}} for a day.',
    idle_other: 'Nothing done on {{name}} for {{count}} days.',
    dueToday: '{{name}} is due today.',
    dueIn_one: '{{name}} is due tomorrow.',
    dueIn_other: '{{name}} is due in {{count}} days.',
    overdue_one: '{{name}} was due yesterday.',
    overdue_other: '{{name}} was due {{count}} days ago.',
    openProject: 'Open the project',
    openCourse: 'Open the course',
    planTask: 'Plan its first task for today',
    planLesson: 'Plan the next lesson for today',
    allPlanned: 'All open tasks of “\u2068{{name}}\u2069” are already planned for today.',
    lastWeek: 'Last week',
    weekBehind_one: '{{name}} you finished {{done}} of the one task you planned.',
    weekBehind_other: '{{name}} you finished {{done}} of the {{count}} tasks you planned.',
    planWeek: 'Plan this week',
    salary: 'Has your {{name}} come in? It is not written down yet.',
    salaryName: 'salary',
    addSalary: 'Add the salary',
    nearLimit: 'You are close to the limit for “{{name}}”: {{spent}} of {{limit}} spent.',
    overLimit: 'You are over the limit for “{{name}}”: {{spent}} spent, and the limit is {{limit}}.',
    openMoney: 'Open Money',
  },

  suggestions: {
    title: 'You could do these today',
    started: 'Worked on for {{time}}, not finished yet',
    important: 'High priority, without a day',
    next: 'Next in the project',
    next_course: 'Next lesson of the course',
    add: 'Today',
    addNamed: 'Plan “{{title}}” for today',
  },
};

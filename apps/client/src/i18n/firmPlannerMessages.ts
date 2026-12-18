/**
 * Text of the planner card of the Reports screen (AF36, flag `firm.reports`): a week of planned hours against capacity
 * per member, and handing a job or task to another member. Merged into `messages` in messages.ts. Keys built at run
 * time: `firm.planner.kind.<job|task>`.
 */
export const firmPlannerMessages = {
  bg: {
    'firm.planner.title': 'Планиране на седмицата',
    'firm.planner.prev': 'Предишна',
    'firm.planner.next': 'Следваща',
    'firm.planner.load': 'Планирани {planned} ч от {capacity} ч ({percent}%)',
    'firm.planner.over': 'над капацитета',
    'firm.planner.none': 'Няма работа със срок тази седмица.',
    'firm.planner.unassigned': 'Без изпълнител',
    'firm.planner.someone': 'Колега',
    'firm.planner.hoursLeft': 'остават {hours} ч',
    'firm.planner.moveTo': 'Прехвърли на {name}',
    'firm.planner.moved': 'Прехвърлено.',
    'firm.planner.failed':
      'Прехвърлянето не е възможно. Работата може да е заключена или проверяващият да е същият човек.',
    'firm.planner.kind.job': 'Работа',
    'firm.planner.kind.task': 'Задача',
    'firm.reports.col.billableValue': 'Стойност на фактурируемото време',
    'firm.reports.col.billedValue': 'Фактурирана стойност',
    'firm.reports.col.wipFees': 'Незавършено производство (такси)',
    'firm.reports.col.unratedHours': 'Часове без ставка',
    'firm.reports.col.cost': 'Разход',
    'firm.reports.col.margin': 'Марж',
  },
  en: {
    'firm.planner.title': 'Plan the week',
    'firm.planner.prev': 'Previous',
    'firm.planner.next': 'Next',
    'firm.planner.load': '{planned} h planned of {capacity} h ({percent}%)',
    'firm.planner.over': 'over capacity',
    'firm.planner.none': 'Nothing due this week.',
    'firm.planner.unassigned': 'Nobody assigned',
    'firm.planner.someone': 'Colleague',
    'firm.planner.hoursLeft': '{hours} h left',
    'firm.planner.moveTo': 'Hand to {name}',
    'firm.planner.moved': 'Handed over.',
    'firm.planner.failed':
      'It could not be handed over. The work may be locked, or the reviewer is the same person.',
    'firm.planner.kind.job': 'Job',
    'firm.planner.kind.task': 'Task',
    'firm.reports.col.billableValue': 'Value of billable time',
    'firm.reports.col.billedValue': 'Billed value',
    'firm.reports.col.wipFees': 'Work in progress (fees)',
    'firm.reports.col.unratedHours': 'Hours without a rate',
    'firm.reports.col.cost': 'Cost',
    'firm.reports.col.margin': 'Margin',
  },
};

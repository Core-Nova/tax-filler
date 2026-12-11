/** The BFF answers 501 `not_implemented` for what no service offers to portal contacts yet (sign, meetings, ...). */
export const isComingSoon = (code: string): boolean => code === 'not_implemented';

/** 400 `client_required`: the contact has several client groups and none was chosen. */
export const isClientRequired = (code: string): boolean => code === 'client_required';

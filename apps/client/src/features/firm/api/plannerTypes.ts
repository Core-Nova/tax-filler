/** One job or task in the planner's week (`GET /api/firm/v1/planner/week`, AF36). `hoursLeft` is a job's unspent budget. */
export interface PlannerItem {
  kind: 'job' | 'task';
  id: string;
  title: string;
  clientId?: string;
  due?: string;
  status: string;
  hoursLeft?: string;
}

/** A member's week: capacity, absence and planned hours as decimal strings, and the work due that week. */
export interface PlannerMember {
  memberId: string;
  capacityHours: string;
  plannedHours: string;
  absenceHours: string;
  items: PlannerItem[];
}

export interface PlannerWeek {
  week: string;
  members: PlannerMember[];
  unassigned: PlannerItem[];
}

/** What a move answers (`POST /api/firm/v1/planner/moves`). */
export interface PlannerMoveResult {
  kind: 'job' | 'task';
  id: string;
  memberId: string;
  version: number;
}

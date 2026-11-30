/** "Who saw my data" (PV09): one access to the person's data by someone else. Codes and opaque ids only. */
export interface DataAccessEntry {
  decisionId: string;
  time: string;
  actor: { relationship: string | null; bundle: string | null; id: string };
  service: string;
  permission: string;
  resourceType: string;
  result: 'allow' | 'deny';
}

export interface DataAccessPage {
  items: DataAccessEntry[];
  nextCursor: string | null;
}

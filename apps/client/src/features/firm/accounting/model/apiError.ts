/** What the notices read of a refused call (`ApiError` of the request layer). */
export interface ApiErrorLike {
  status: number;
  code: string;
  errors: readonly { code: string; field?: string }[];
  details: Record<string, unknown>;
}

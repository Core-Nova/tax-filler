/**
 * Caps retries to a fraction of the traffic so they cannot amplify an outage: every request adds `ratio` of a token
 * (up to `max`), every retry takes one. A burst of failures can retry `initial` times, after that one retry per
 * `1 / ratio` requests.
 */
export class RetryBudget {
  private tokens: number;

  constructor(
    private readonly ratio = 0.1,
    private readonly max = 10,
    initial = 5,
  ) {
    this.tokens = Math.min(initial, max);
  }

  recordRequest(): void {
    this.tokens = Math.min(this.max, this.tokens + this.ratio);
  }

  /** True and takes a token when a retry is allowed. */
  tryWithdraw(): boolean {
    if (this.tokens < 1) return false;
    this.tokens -= 1;
    return true;
  }
}

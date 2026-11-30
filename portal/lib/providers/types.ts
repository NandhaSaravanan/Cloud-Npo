export interface UsageSample {
  gpuHours: number;
  dollarsSpent: number;
  utilizationPct: number | null;
  polledAt: Date;
}

export interface UsageProvider {
  readonly name: string;
  /**
   * Usage since the previous poll for one provider account/workspace.
   * Implementations must return only new usage (deltas): the cron adds
   * dollarsSpent to tranches.amount_used.
   */
  pollUsage(accountRef: string, since: Date | null): Promise<UsageSample[]>;
}

export class NotImplementedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "NotImplementedError";
  }
}

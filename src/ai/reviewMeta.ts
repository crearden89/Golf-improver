/** The quick AI coach review's model. */
export const REVIEW_MODEL = 'claude-opus-5-5';
/** Deep analysis's model: the newest, because the club line and the coaching rest on how well it reads pictures. */
export const DEEP_MODEL = 'claude-opus-5-6';
/** US$ per million tokens (input, output), the same for both models. */
export const PRICE = { input: 4, output: 20 };

export class ReviewError extends Error {}

/** What calls to Claude used. */
export interface Spent {
  model: string;
  inputTokens: number;
  outputTokens: number;
}

/** A call that was charged for but gave nothing usable. It says what it cost, so the page never shows it as free. */
export class ChargedError extends ReviewError {
  spent: Spent;
  constructor(message: string, spent: Spent) {
    super(message);
    // Only these three: a caller may pass Claude's whole reply, and this gets saved with the analysis.
    this.spent = { model: spent.model, inputTokens: spent.inputTokens, outputTokens: spent.outputTokens };
  }
}

/** What the golfer is told a Deep analysis costs before it runs: an estimate (upgrade design). The page then shows what each run cost. */
export const DEEP_COST = { bothSteps: 'About 50–70 US cents', coachingOnly: 'About 10 US cents' } as const;

/** Approximate cost in US cents for token counts. */
export function costCents(inputTokens: number, outputTokens: number): number {
  return Math.round(((inputTokens * PRICE.input + outputTokens * PRICE.output) / 1_000_000) * 100 * 10) / 10;
}

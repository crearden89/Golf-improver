export const REVIEW_MODEL = 'claude-opus-5-5';
/** US$ per million tokens for the review model (input, output). */
export const PRICE = { input: 4, output: 20 };

export class ReviewError extends Error {}

/** Approximate cost in US cents for token counts. */
export function costCents(inputTokens: number, outputTokens: number): number {
  return Math.round(((inputTokens * PRICE.input + outputTokens * PRICE.output) / 1_000_000) * 100 * 10) / 10;
}

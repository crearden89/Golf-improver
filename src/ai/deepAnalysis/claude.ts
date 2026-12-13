/**
 * The one way Deep analysis calls Claude (spec 8.3 and 10): the same SDK settings and the same
 * plain-words errors as the AI coach review in src/ai/swingReview.ts, which this copies rather than
 * changes (ruling 4). Only the gridded stills and the words are sent, never the video.
 */
import Anthropic from '@anthropic-ai/sdk';
import { transformJSONSchema } from '@anthropic-ai/sdk/lib/transform-json-schema';
import { REVIEW_MODEL, ReviewError } from '../reviewMeta';

export interface ClaudeCall {
  apiKey: string;
  system: string;
  text: string;
  /** JPEG images, base64 without the data: prefix, sent before the words. */
  imagesBase64?: string[];
  /** spec 8.3 and 10: the answer must fit this JSON schema (structured output). */
  schema: Record<string, unknown>;
  /** spec "Cost and time": Cancel stops the request too. */
  signal?: AbortSignal;
}

export interface ClaudeReply {
  /** The parsed JSON. Callers still check it before using it. */
  result: unknown;
  model: string;
  inputTokens: number;
  outputTokens: number;
}

const cancelled = () => new DOMException('Cancelled', 'AbortError');

export async function askClaude(call: ClaudeCall): Promise<ClaudeReply> {
  if (call.signal?.aborted) throw cancelled();
  const client = new Anthropic({ apiKey: call.apiKey, dangerouslyAllowBrowser: true });
  const images = (call.imagesBase64 ?? []).map((data) => ({
    type: 'image' as const,
    source: { type: 'base64' as const, media_type: 'image/jpeg' as const, data },
  }));

  let response;
  try {
    response = await client.beta.messages.create(
      {
        model: REVIEW_MODEL,
        max_tokens: 16000,
        betas: ['server-side-fallback-2026-07-01'],
        fallbacks: 'default',
        thinking: { type: 'adaptive' },
        // Structured outputs answer 400 to rules such as "exactly 2 items" (COACH_SCHEMA), so the SDK's
        // transform moves them into the field's description; the code checks them (spec 10).
        output_config: { effort: 'medium', format: { type: 'json_schema', schema: transformJSONSchema(call.schema) } },
        system: call.system,
        messages: [{ role: 'user', content: [...images, { type: 'text', text: call.text }] }],
      },
      { signal: call.signal },
    );
  } catch (e) {
    // The SDK reports Cancel as an API error; it is the golfer's choice, not a fault.
    if (call.signal?.aborted) throw cancelled();
    if (e instanceof Anthropic.AuthenticationError) throw new ReviewError('Your API key was not accepted. Check it in Settings.');
    if (e instanceof Anthropic.PermissionDeniedError) throw new ReviewError('This API key does not have permission. Check your Anthropic Console account.');
    if (e instanceof Anthropic.RateLimitError) throw new ReviewError('Too many requests right now. Wait a minute and try again.');
    if (e instanceof Anthropic.BadRequestError) throw new ReviewError(`The request was rejected: ${e.message}`);
    if (e instanceof Anthropic.APIConnectionError) throw new ReviewError('No connection to the AI coach. Check your internet connection.');
    if (e instanceof Anthropic.APIError) throw new ReviewError(`The AI coach returned an error (${e.status ?? 'unknown'}). Try again shortly.`);
    throw e;
  }

  if (response.stop_reason === 'refusal') {
    throw new ReviewError('The AI coach declined to review this clip. Try a clearer clip of the swing.');
  }
  if (response.stop_reason === 'max_tokens') {
    throw new ReviewError('The review was cut short. Try again.');
  }
  const text = response.content
    .filter((b) => b.type === 'text')
    .map((b) => (b as { text: string }).text)
    .join('');
  let result: unknown;
  try {
    result = JSON.parse(text);
  } catch {
    throw new ReviewError('The AI coach replied in an unexpected format. Try again.');
  }
  return { result, model: response.model, inputTokens: response.usage.input_tokens, outputTokens: response.usage.output_tokens };
}

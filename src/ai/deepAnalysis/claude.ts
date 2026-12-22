/**
 * The one way Deep analysis calls Claude (spec 8.3 and 10; upgrade design of 22/12/2026). Its settings
 * and plain-words errors began as a copy of the AI coach review's in src/ai/swingReview.ts, which it
 * leaves alone (ruling 4). Only still pictures and words are sent, never the video.
 */
import Anthropic from '@anthropic-ai/sdk';
import { transformJSONSchema } from '@anthropic-ai/sdk/lib/transform-json-schema';
import { ChargedError, DEEP_MODEL, ReviewError, type Spent } from '../reviewMeta';

/** A JPEG to send, with the short name that goes in front of it so Claude can't mix several up (the API's vision guide). */
export interface Picture {
  label: string;
  /** Without the data: prefix. */
  base64: string;
}

export interface ClaudeCall {
  apiKey: string;
  system: string;
  text: string;
  /** Sent before the words, in this order. */
  pictures?: Picture[];
  /** spec 8.3 and 10: the answer must fit this JSON schema (structured output). */
  schema: Record<string, unknown>;
  /** spec "Cost and time": Cancel stops the request too. */
  signal?: AbortSignal;
}

/** The parsed JSON and what it took to get it. Callers still check the JSON before using it. */
export interface ClaudeReply extends Spent {
  result: unknown;
}

/** Room for Claude's thinking and its answer: about twice what's expected, as the docs advise for an answer held to a schema. */
const MAX_TOKENS = 32_000;
const UNEXPECTED = 'The AI coach replied in an unexpected format. Try again.';
const LOST = 'We lost the connection to the AI coach. Check your internet, keep Circled open and try again.';

const cancelled = () => new DOMException('Cancelled', 'AbortError');

export async function askClaude(call: ClaudeCall): Promise<ClaudeReply> {
  const spent: Spent = { model: DEEP_MODEL, inputTokens: 0, outputTokens: 0 };
  const failed = (message: string) => (spent.inputTokens > 0 ? new ChargedError(message, { ...spent }) : new ReviewError(message));

  // The API can stop without an answer that fits the schema. It charges for that, and the same
  // request can work the next time, so it gets one more go.
  for (let attempt = 0; attempt < 2; attempt++) {
    let reply;
    try {
      reply = await send(call);
    } catch (e) {
      if (e instanceof ReviewError) throw failed(e.message);
      throw e;
    }
    // Anthropic charges for a refusal once Claude has started answering, and not before for the kinds a swing could get.
    const refused = reply.stop_reason === 'refusal';
    if (!refused || reply.usage.output_tokens > 0) {
      spent.model = reply.model;
      spent.inputTokens += reply.usage.input_tokens;
      spent.outputTokens += reply.usage.output_tokens;
    }
    if (refused) throw failed('The AI coach declined to review this clip. Try a clearer clip of the swing.');
    if (reply.stop_reason === 'schema_enforcement_failed') continue;
    if (reply.stop_reason === 'max_tokens') throw failed('The review was cut short. Try again.');
    try {
      // The last block of text: if another model took over part-way, an unfinished answer sits before it.
      const text = reply.content.filter((b) => b.type === 'text').at(-1)?.text ?? '';
      return { result: JSON.parse(text), ...spent };
    } catch {
      throw failed(UNEXPECTED);
    }
  }
  throw failed(UNEXPECTED);
}

/**
 * What to tell the golfer when Anthropic stops for money. Their own monthly limit (Settings asks them to
 * set one) and an empty balance both come back as a "bad request", so only the API's words tell them from
 * a fault in ours. If those words ever change, the golfer sees them as they are.
 */
function moneyProblem(e: InstanceType<typeof Anthropic.APIError>): string | null {
  const said = e.apiMessage ?? '';
  if (said.startsWith('You have reached your specified')) return 'You’ve reached the monthly spend limit on your Anthropic account. Raise it in the Console, or wait until next month.';
  if (e.status === 402 || said.includes('credit balance is too low')) return 'Your Anthropic account is out of credit, or its payment details need fixing. Check Billing in the Console, then try again.';
  return null;
}

/** One request, with every problem in words the golfer can act on. */
async function send(call: ClaudeCall) {
  if (call.signal?.aborted) throw cancelled();
  const client = new Anthropic({ apiKey: call.apiKey, dangerouslyAllowBrowser: true });
  const pictures = (call.pictures ?? []).flatMap((p) => [
    { type: 'text' as const, text: p.label },
    { type: 'image' as const, source: { type: 'base64' as const, media_type: 'image/jpeg' as const, data: p.base64 } },
  ]);
  try {
    // Streamed so the connection never looks dead while Claude studies the pictures.
    return await client.beta.messages
      .stream(
        {
          model: DEEP_MODEL,
          max_tokens: MAX_TOKENS,
          betas: ['server-side-fallback-2026-07-01'],
          fallbacks: 'default',
          thinking: { type: 'adaptive' },
          // Structured outputs answer 400 to rules such as "exactly 2 items" (COACH_SCHEMA), so the SDK's
          // transform moves them into the field's description; the code checks them (spec 10).
          output_config: { effort: 'medium', format: { type: 'json_schema', schema: transformJSONSchema(call.schema) } },
          system: call.system,
          messages: [{ role: 'user', content: [...pictures, { type: 'text', text: call.text }] }],
        },
        { signal: call.signal },
      )
      .finalMessage();
  } catch (e) {
    // The SDK reports Cancel as an API error; it is the golfer's choice, not a fault.
    if (call.signal?.aborted) throw cancelled();
    const money = e instanceof Anthropic.APIError ? moneyProblem(e) : null;
    if (money) throw new ReviewError(money);
    if (e instanceof Anthropic.AuthenticationError) throw new ReviewError('Your API key was not accepted. Check it in Settings.');
    if (e instanceof Anthropic.PermissionDeniedError) throw new ReviewError('This API key does not have permission. Check your Anthropic Console account.');
    if (e instanceof Anthropic.RateLimitError) throw new ReviewError('Too many requests right now. Wait a minute and try again.');
    if (e instanceof Anthropic.BadRequestError) throw new ReviewError(`The request was rejected: ${e.message}`);
    if (e instanceof Anthropic.APIConnectionError) throw new ReviewError(LOST);
    if (e instanceof Anthropic.APIError) throw new ReviewError(`The AI coach returned an error (${e.status ?? e.type ?? 'unknown'}). Try again shortly.`);
    // What's left from the SDK is a reply that ended part-way, such as when the phone puts the app to sleep.
    if (e instanceof Anthropic.AnthropicError) throw new ReviewError(LOST);
    throw e;
  }
}

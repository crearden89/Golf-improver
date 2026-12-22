import { afterEach, describe, expect, it, vi } from 'vitest';
import { askClaude } from './claude';
import { ChargedError, DEEP_MODEL, ReviewError } from '../reviewMeta';
import { CHECK_KEYS, COACH_SCHEMA } from './prompts';

const schema = { type: 'object', additionalProperties: false, required: ['ok'], properties: { ok: { type: 'boolean' } } };
const call = { apiKey: 'sk-ant-test', system: 'You find the clubhead.', text: 'Find it.', pictures: [{ label: 'Frame 1:', base64: 'AAAA' }, { label: 'Frame 2:', base64: 'BBBB' }], schema };

interface Block {
  type: string;
  [field: string]: unknown;
}
interface Reply {
  model: string;
  content: Block[];
  stop_reason: string;
  stop_details: object | null;
  usage: { input_tokens: number; output_tokens: number };
}
const message = (over: Partial<Reply> = {}): Reply => ({
  model: DEEP_MODEL,
  content: [{ type: 'text', text: '{"ok":true}' }],
  stop_reason: 'end_turn',
  stop_details: null,
  usage: { input_tokens: 12000, output_tokens: 900 },
  ...over,
});

/** The events the API streams for a reply, in its order. Text arrives in two pieces, as it does for real. */
function events(m: Reply): { type: string; [field: string]: unknown }[] {
  const blocks = m.content.flatMap((b, index) => {
    const start = { type: 'content_block_start', index, content_block: b.type === 'text' ? { type: 'text', text: '' } : b };
    const text = b.type === 'text' ? String(b.text) : '';
    const half = Math.ceil(text.length / 2);
    const pieces = text ? [text.slice(0, half), text.slice(half)] : [];
    return [start, ...pieces.map((p) => ({ type: 'content_block_delta', index, delta: { type: 'text_delta', text: p } })), { type: 'content_block_stop', index }];
  });
  return [
    { type: 'message_start', message: { id: 'msg_1', type: 'message', role: 'assistant', model: m.model, content: [], stop_reason: null, stop_details: null, usage: { input_tokens: m.usage.input_tokens, output_tokens: 1 } } },
    ...blocks,
    { type: 'message_delta', delta: { stop_reason: m.stop_reason, stop_details: m.stop_details, stop_sequence: null }, usage: { output_tokens: m.usage.output_tokens } },
    { type: 'message_stop' },
  ];
}
const streamed = (list: { type: string }[]) =>
  new Response(list.map((e) => `event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`).join(''), { headers: { 'content-type': 'text/event-stream', 'request-id': 'req_test' } });

/** Answers each request in turn with a streamed reply. */
function replies(...list: Reply[]) {
  const spy = vi.spyOn(globalThis, 'fetch');
  for (const m of list) spy.mockResolvedValueOnce(streamed(events(m)));
  return spy;
}
const bodyOf = (spy: ReturnType<typeof replies>, n = 0) => JSON.parse((spy.mock.calls[n][1] as RequestInit).body as string);
const failure = (pending: Promise<unknown>) => pending.then(() => expect.fail('it should have failed'), (e: unknown) => e);

afterEach(() => vi.restoreAllMocks());

describe('askClaude (spec 8.3 and 10)', () => {
  it('sends the pictures and words to the newest model, and streams the reply so a long wait isn’t a dead connection', async () => {
    const fetchSpy = replies(message());
    const r = await askClaude(call);
    expect(r).toEqual({ result: { ok: true }, model: DEEP_MODEL, inputTokens: 12000, outputTokens: 900 });

    const [url, init] = fetchSpy.mock.calls[0] as [string, RequestInit];
    expect(String(url)).toContain('/v1/messages');
    const body = bodyOf(fetchSpy);
    expect(body.model).toBe(DEEP_MODEL);
    expect(body.stream).toBe(true);
    expect(body.max_tokens).toBe(32000);
    expect(body.fallbacks).toBe('default');
    expect(body.thinking).toEqual({ type: 'adaptive' });
    expect(body.output_config).toEqual({ effort: 'medium', format: { type: 'json_schema', schema } });
    expect(body.system).toBe('You find the clubhead.');
    const content = body.messages[0].content;
    // Each picture has its name in front of it, so Claude can't mix them up; the question comes last.
    expect(content).toEqual([
      { type: 'text', text: 'Frame 1:' },
      { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: 'AAAA' } },
      { type: 'text', text: 'Frame 2:' },
      { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: 'BBBB' } },
      { type: 'text', text: 'Find it.' },
    ]);
    const headers = new Headers(init.headers);
    expect(headers.get('anthropic-beta')).toContain('server-side-fallback-2026-07-01');
    expect(headers.get('anthropic-dangerous-direct-browser-access')).toBe('true');
  });

  it('sends only schema rules the API accepts, and keeps the rest as words (spec 10: 2 strong points, 3 drills)', async () => {
    const fetchSpy = replies(message({ content: [{ type: 'text', text: '{}' }] }));
    await askClaude({ ...call, schema: COACH_SCHEMA as unknown as Record<string, unknown> });
    const sent = bodyOf(fetchSpy).output_config.format.schema;
    // Structured outputs answer 400 to array limits beyond minItems 0 or 1, and to number and length limits.
    const refused: string[] = [];
    const walk = (node: unknown, path: string) => {
      if (!node || typeof node !== 'object') return;
      for (const [k, v] of Object.entries(node)) {
        const limit = k === 'maxItems' || (k === 'minItems' && typeof v === 'number' && v > 1) || ['minimum', 'maximum', 'minLength', 'maxLength'].includes(k);
        if (limit) refused.push(`${path}.${k}`);
        walk(v, `${path}.${k}`);
      }
    };
    walk(sent, 'schema');
    expect(refused).toEqual([]);
    expect(sent.properties.strongPoints.description).toContain('minItems: 2');
    expect(sent.properties.drills.description).toContain('minItems: 3');
    expect(sent.properties.mainFix.properties.checkKey.enum).toEqual([...CHECK_KEYS]);
    expect(sent.required).toEqual(['strongPoints', 'mainFix', 'drills', 'howToCheck', 'seen', 'styleMatch']);
  });

  it('reads the answer from the last block of text, after a hand-over to another model part-way', async () => {
    replies(
      message({
        content: [
          { type: 'text', text: '{"ok":fal' },
          { type: 'fallback', from: { model: DEEP_MODEL }, to: { model: 'claude-other' }, trigger: { type: 'refusal', category: null } },
          { type: 'text', text: '{"ok":true}' },
        ],
      }),
    );
    expect(await askClaude(call)).toMatchObject({ result: { ok: true }, model: 'claude-other' });
  });

  it('sends the request once more when the answer couldn’t be made to fit, and counts both', async () => {
    const fetchSpy = replies(message({ content: [], stop_reason: 'schema_enforcement_failed' }), message());
    expect(await askClaude(call)).toEqual({ result: { ok: true }, model: DEEP_MODEL, inputTokens: 24000, outputTokens: 1800 });
    expect(fetchSpy).toHaveBeenCalledTimes(2);
    expect(bodyOf(fetchSpy, 1)).toEqual(bodyOf(fetchSpy, 0));
  });

  it('gives up the second time, in plain words, with what both cost', async () => {
    const misfit = message({ content: [{ type: 'text', text: '{"ok":tr' }], stop_reason: 'schema_enforcement_failed' });
    const fetchSpy = replies(misfit, misfit);
    const e = await failure(askClaude(call));
    expect(fetchSpy).toHaveBeenCalledTimes(2);
    expect(e).toBeInstanceOf(ChargedError);
    expect(e).toMatchObject({ message: 'The AI coach replied in an unexpected format. Try again.', spent: { model: DEEP_MODEL, inputTokens: 24000, outputTokens: 1800 } });
  });

  it('keeps the cost of the first try when the second gets no answer', async () => {
    const fetchSpy = replies(message({ content: [], stop_reason: 'schema_enforcement_failed' }));
    fetchSpy.mockResolvedValueOnce(
      new Response(JSON.stringify({ type: 'error', error: { type: 'invalid_request_error', message: 'too big' } }), { status: 400, headers: { 'content-type': 'application/json' } }),
    );
    const e = await failure(askClaude(call));
    expect(e).toBeInstanceOf(ChargedError);
    expect((e as ChargedError).message).toContain('The request was rejected');
    expect((e as ChargedError).spent).toEqual({ model: DEEP_MODEL, inputTokens: 12000, outputTokens: 900 });
  });

  it('says what a cut-short or unreadable reply cost', async () => {
    replies(message({ content: [{ type: 'text', text: '{"ok":tr' }], stop_reason: 'max_tokens' }));
    expect(await failure(askClaude(call))).toMatchObject({ message: 'The review was cut short. Try again.', spent: { inputTokens: 12000, outputTokens: 900 } });
    vi.restoreAllMocks();
    replies(message({ content: [{ type: 'text', text: 'not json' }] }));
    expect(await failure(askClaude(call))).toMatchObject({ message: 'The AI coach replied in an unexpected format. Try again.', spent: { inputTokens: 12000, outputTokens: 900 } });
    vi.restoreAllMocks();
    replies(message({ content: [] }));
    expect(await failure(askClaude(call))).toMatchObject({ message: 'The AI coach replied in an unexpected format. Try again.' });
  });

  it('counts a refusal only once Claude had started answering, as Anthropic charges for it', async () => {
    const refusal = { content: [], stop_reason: 'refusal', stop_details: { type: 'refusal', category: null, explanation: null } };
    replies(message({ ...refusal, usage: { input_tokens: 12000, output_tokens: 0 } }));
    const before = await failure(askClaude(call));
    expect(before).toBeInstanceOf(ReviewError);
    expect(before).not.toBeInstanceOf(ChargedError);
    expect(before).toMatchObject({ message: 'The AI coach declined to review this clip. Try a clearer clip of the swing.' });
    vi.restoreAllMocks();
    replies(message({ ...refusal, usage: { input_tokens: 12000, output_tokens: 40 } }));
    expect(await failure(askClaude(call))).toMatchObject({ spent: { inputTokens: 12000, outputTokens: 40 } });
  });

  it('turns a bad key into a plain message', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ type: 'error', error: { type: 'authentication_error', message: 'invalid x-api-key' } }), { status: 401, headers: { 'content-type': 'application/json' } }),
    );
    await expect(askClaude(call)).rejects.toThrow('API key was not accepted');
  });

  it.each([
    // The monthly limit Settings asks the golfer to set comes back as a "bad request" (API docs, "Setting your own spend limit").
    ['the golfer’s monthly limit is reached', 400, 'invalid_request_error', 'You have reached your specified API usage limits. You will regain access on 2027-01-01 at 00:00 UTC.', 'You’ve reached the monthly spend limit on your Anthropic account. Raise it in the Console, or wait until next month.'],
    ['a workspace’s limit is reached', 400, 'invalid_request_error', 'You have reached your specified workspace API usage limits. You will regain access on 2027-01-01 at 00:00 UTC.', 'You’ve reached the monthly spend limit on your Anthropic account. Raise it in the Console, or wait until next month.'],
    ['the credit runs out', 400, 'invalid_request_error', 'Your credit balance is too low to access the Anthropic API. Please go to Plans & Billing to upgrade or purchase credits.', 'Your Anthropic account is out of credit, or its payment details need fixing. Check Billing in the Console, then try again.'],
    ['the payment details are wrong', 402, 'billing_error', 'There is an issue with your billing.', 'Your Anthropic account is out of credit, or its payment details need fixing. Check Billing in the Console, then try again.'],
  ])('says what to do when %s', async (_when, status, type, message, words) => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify({ type: 'error', error: { type, message } }), { status, headers: { 'content-type': 'application/json' } }));
    const e = await failure(askClaude(call));
    expect(e).toBeInstanceOf(ReviewError);
    expect((e as ReviewError).message).toBe(words);
  });

  it('says so in plain words when the connection drops part-way', async () => {
    const dropped = events(message()).slice(0, 3);
    // Closed early, with no error of its own.
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(streamed(dropped));
    const early = await failure(askClaude(call));
    expect(early).toBeInstanceOf(ReviewError);
    expect(early).toMatchObject({ message: 'We lost the connection to the AI coach. Check your internet, keep Circled open and try again.' });
    vi.restoreAllMocks();
    // Broken off while reading.
    const text = dropped.map((e) => `event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`).join('');
    const broken = new ReadableStream({
      start(c) {
        c.enqueue(new TextEncoder().encode(text));
      },
      pull(c) {
        c.error(new TypeError('Load failed'));
      },
    });
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(broken, { headers: { 'content-type': 'text/event-stream' } }));
    expect(await failure(askClaude(call))).toMatchObject({ message: 'We lost the connection to the AI coach. Check your internet, keep Circled open and try again.' });
  });

  it('says so in plain words when Claude reports an error part-way', async () => {
    const list = [...events(message()).slice(0, 2), { type: 'error', error: { type: 'overloaded_error', message: 'Overloaded' } }];
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(streamed(list));
    const e = await failure(askClaude(call));
    expect(e).toBeInstanceOf(ReviewError);
    expect(e).toMatchObject({ message: 'The AI coach returned an error (overloaded_error). Try again shortly.' });
  });

  it('stops on Cancel without calling it an error', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(
      (_url, init) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')));
        }),
    );
    const controller = new AbortController();
    const pending = askClaude({ ...call, signal: controller.signal });
    controller.abort();
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
    await expect(askClaude({ ...call, signal: controller.signal })).rejects.toMatchObject({ name: 'AbortError' });
  });

  it('stops on Cancel while the reply is arriving', async () => {
    const controller = new AbortController();
    vi.spyOn(globalThis, 'fetch').mockImplementation((_url, init) => {
      const body = new ReadableStream({
        start(c) {
          c.enqueue(new TextEncoder().encode(`event: message_start\ndata: ${JSON.stringify(events(message())[0])}\n\n`));
          init?.signal?.addEventListener('abort', () => c.error(new DOMException('Aborted', 'AbortError')));
          setTimeout(() => controller.abort(), 5);
        },
      });
      return Promise.resolve(new Response(body, { headers: { 'content-type': 'text/event-stream' } }));
    });
    await expect(askClaude({ ...call, signal: controller.signal })).rejects.toMatchObject({ name: 'AbortError' });
  });
});

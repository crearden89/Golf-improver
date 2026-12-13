import { afterEach, describe, expect, it, vi } from 'vitest';
import { askClaude } from './claude';
import { ReviewError } from '../reviewMeta';

const schema = { type: 'object', additionalProperties: false, required: ['ok'], properties: { ok: { type: 'boolean' } } };
const call = { apiKey: 'sk-ant-test', system: 'You find the clubhead.', text: 'Find it.', imagesBase64: ['AAAA', 'BBBB'], schema };

function reply(body: object, status = 200) {
  return vi.spyOn(globalThis, 'fetch').mockResolvedValue(
    new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'request-id': 'req_test' } }),
  );
}
const message = (over: object) => ({
  id: 'msg_1',
  type: 'message',
  role: 'assistant',
  model: 'claude-opus-5-5',
  content: [{ type: 'text', text: '{"ok":true}' }],
  stop_reason: 'end_turn',
  stop_details: null,
  usage: { input_tokens: 12000, output_tokens: 900 },
  ...over,
});

afterEach(() => vi.restoreAllMocks());

describe('askClaude (spec 8.3 and 10: the same settings and error words as the AI coach review)', () => {
  it('sends the images and words with the review’s model and settings, and reads the reply', async () => {
    const fetchSpy = reply(message({}));
    const r = await askClaude(call);
    expect(r).toEqual({ result: { ok: true }, model: 'claude-opus-5-5', inputTokens: 12000, outputTokens: 900 });

    const [url, init] = fetchSpy.mock.calls[0] as [string, RequestInit];
    expect(String(url)).toContain('/v1/messages');
    const body = JSON.parse(init.body as string);
    expect(body.model).toBe('claude-opus-5-5');
    expect(body.max_tokens).toBe(16000);
    expect(body.fallbacks).toBe('default');
    expect(body.thinking).toEqual({ type: 'adaptive' });
    expect(body.output_config).toEqual({ effort: 'medium', format: { type: 'json_schema', schema } });
    expect(body.system).toBe('You find the clubhead.');
    const content = body.messages[0].content;
    expect(content.map((c: { type: string }) => c.type)).toEqual(['image', 'image', 'text']);
    expect(content[1].source).toEqual({ type: 'base64', media_type: 'image/jpeg', data: 'BBBB' });
    expect(content[2].text).toBe('Find it.');
    const headers = new Headers(init.headers);
    expect(headers.get('anthropic-beta')).toContain('server-side-fallback-2026-07-01');
    expect(headers.get('anthropic-dangerous-direct-browser-access')).toBe('true');
  });

  it('reports a refusal, a cut-short reply and an unreadable reply in plain words', async () => {
    reply(message({ content: [], stop_reason: 'refusal', stop_details: { type: 'refusal', category: null, explanation: null } }));
    await expect(askClaude(call)).rejects.toBeInstanceOf(ReviewError);
    vi.restoreAllMocks();
    reply(message({ stop_reason: 'max_tokens' }));
    await expect(askClaude(call)).rejects.toThrow('cut short');
    vi.restoreAllMocks();
    reply(message({ content: [{ type: 'text', text: 'not json' }] }));
    await expect(askClaude(call)).rejects.toThrow('unexpected format');
  });

  it('turns a bad key into a plain message', async () => {
    reply({ type: 'error', error: { type: 'authentication_error', message: 'invalid x-api-key' } }, 401);
    await expect(askClaude(call)).rejects.toThrow('API key was not accepted');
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
});

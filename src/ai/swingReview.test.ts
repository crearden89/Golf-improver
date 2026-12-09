import { afterEach, describe, expect, it, vi } from 'vitest';
import { runSwingReview, systemPrompt, userPrompt } from './swingReview';
import { ReviewError } from './reviewMeta';
import type { SwingClip } from '../domain/types';

const clip: SwingClip = {
  createdAt: '2026-12-09T10:00:00Z',
  kind: 'video',
  blob: new Blob(),
  mimeType: 'video/mp4',
  club: '7-iron',
  angle: 'faceOn',
  startDirection: 'left',
  curve: 'left',
  strike: 'fat',
  note: 'usual miss',
};
const frames = [
  { time: 0.5, dataUrl: 'data:image/jpeg;base64,AAAA' },
  { time: 1.0, dataUrl: 'data:image/jpeg;base64,BBBB' },
];
const ctx = { handedness: 'left' as const, stage: 1 as const, focus: 'teeShot' as const };

const result = {
  observations: ['Lead arm bends at the top'],
  primaryFault: 'Open clubface at impact',
  whyItMatters: 'Starts the ball left and curves it further left for a left-hander.',
  oneFix: 'Strengthen the lead-hand grip.',
  drill: { name: 'Grip check', steps: ['See 2–3 knuckles'], measure: '10 of 10 grips correct' },
  libraryDrillId: 'grip-check',
  filmNextTime: 'Down the line at hip height.',
  confidence: 'medium',
};

function mockResponse(body: object, status = 200) {
  return vi.spyOn(globalThis, 'fetch').mockResolvedValue(
    new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'request-id': 'req_test' } }),
  );
}

afterEach(() => vi.restoreAllMocks());

describe('prompts', () => {
  it('tells the coach the golfer is left-handed with mirrored directions', () => {
    const p = systemPrompt(ctx);
    expect(p).toContain('left-handed');
    expect(p).toContain('lead side is the right side');
    expect(p).toContain('slice or fade curves left');
    expect(p).toContain('Break 100');
  });
  it('describes the reported flight for a lefty', () => {
    const u = userPrompt(clip, 'left', [0.5, 1]);
    expect(u).toContain('push side');
    expect(u).toContain('slice/fade');
    expect(u).toContain('face-on');
  });
});

describe('runSwingReview', () => {
  it('sends frames with the right model and settings, and parses the reply', async () => {
    const fetchSpy = mockResponse({
      id: 'msg_1',
      type: 'message',
      role: 'assistant',
      model: 'claude-opus-5-5',
      content: [{ type: 'text', text: JSON.stringify(result) }],
      stop_reason: 'end_turn',
      stop_details: null,
      usage: { input_tokens: 6000, output_tokens: 1500 },
    });
    const r = await runSwingReview('sk-ant-test', clip, frames, ctx);
    expect(r.result.primaryFault).toBe('Open clubface at impact');
    expect(r.inputTokens).toBe(6000);

    const [url, init] = fetchSpy.mock.calls[0] as [string, RequestInit];
    expect(String(url)).toContain('/v1/messages');
    const body = JSON.parse(init.body as string);
    expect(body.model).toBe('claude-opus-5-5');
    expect(body.fallbacks).toBe('default');
    expect(body.thinking).toEqual({ type: 'adaptive' });
    expect(body.output_config.effort).toBe('medium');
    expect(body.output_config.format.type).toBe('json_schema');
    expect(body.output_config.format.schema.properties.libraryDrillId.enum).toContain('grip-check');
    const images = body.messages[0].content.filter((c: { type: string }) => c.type === 'image');
    expect(images).toHaveLength(2);
    expect(images[0].source.data).toBe('AAAA');
    const headers = new Headers(init.headers);
    expect(headers.get('anthropic-beta')).toContain('server-side-fallback-2026-07-01');
    expect(headers.get('anthropic-dangerous-direct-browser-access')).toBe('true');
  });

  it('reports a refusal clearly', async () => {
    mockResponse({
      id: 'msg_2',
      type: 'message',
      role: 'assistant',
      model: 'claude-opus-5-5',
      content: [],
      stop_reason: 'refusal',
      stop_details: { type: 'refusal', category: null, explanation: null },
      usage: { input_tokens: 10, output_tokens: 0 },
    });
    await expect(runSwingReview('sk-ant-test', clip, frames, ctx)).rejects.toBeInstanceOf(ReviewError);
  });

  it('turns a bad key into a plain message', async () => {
    mockResponse({ type: 'error', error: { type: 'authentication_error', message: 'invalid x-api-key' } }, 401);
    await expect(runSwingReview('sk-ant-bad', clip, frames, ctx)).rejects.toThrow('API key was not accepted');
  });
});

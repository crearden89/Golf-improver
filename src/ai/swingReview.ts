import Anthropic from '@anthropic-ai/sdk';
import type { FocusArea, Handedness, StageId, SwingClip, SwingReviewResult } from '../domain/types';
import { describeFlight, sides } from '../domain/handedness';
import { getStage } from '../domain/stages';
import { FOCUS_LABEL } from '../domain/focus';
import type { Frame } from './frames';
import { DRILLS } from '../domain/drills';

import { REVIEW_MODEL, ReviewError } from './reviewMeta';

const SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['observations', 'primaryFault', 'whyItMatters', 'oneFix', 'drill', 'libraryDrillId', 'filmNextTime', 'confidence'],
  properties: {
    observations: {
      type: 'array',
      items: { type: 'string' },
      description: '2–5 short, specific things you can see in the frames, using lead/trail language.',
    },
    primaryFault: { type: 'string', description: 'The single biggest fault, in plain words.' },
    whyItMatters: { type: 'string', description: 'How this fault causes the ball flight or strike the golfer reported.' },
    oneFix: { type: 'string', description: 'One change to make. Just one.' },
    drill: {
      type: 'object',
      additionalProperties: false,
      required: ['name', 'steps', 'measure'],
      properties: {
        name: { type: 'string' },
        steps: { type: 'array', items: { type: 'string' } },
        measure: { type: 'string', description: 'How to tell it is working, e.g. "7 of 10 strikes miss the towel".' },
      },
    },
    libraryDrillId: {
      type: 'string',
      enum: [...DRILLS.map((d) => d.id), 'none'],
      description: 'The id of the drill from the app library that best matches the fix, or "none".',
    },
    filmNextTime: { type: 'string', description: 'What angle or moment to film next time to check progress.' },
    confidence: { type: 'string', enum: ['low', 'medium', 'high'] },
  },
};

export interface ReviewContext {
  handedness: Handedness;
  stage: StageId;
  focus: FocusArea;
}

export function systemPrompt(ctx: ReviewContext): string {
  const s = sides(ctx.handedness);
  const stage = getStage(ctx.stage);
  return [
    'You are a patient, practical golf coach reviewing still frames from a student’s swing video or photo.',
    `The golfer is ${ctx.handedness}-handed. Their lead side is the ${s.leadSide} side and their trail side is the ${s.trailSide}. For this golfer a slice or fade curves ${s.sliceSide} and a hook or draw curves ${s.hookSide}; a push starts ${s.sliceSide} and a pull starts ${s.hookSide}.`,
    'Mirror any standard right-handed instruction. Prefer “lead” and “trail” over left and right. If you must use left or right, double-check it for this golfer’s hand.',
    `They are working on stage "${stage.name}" (target: score under ${stage.target}). Their biggest scoring leak right now is ${FOCUS_LABEL[ctx.focus].toLowerCase()}.`,
    'Diagnose from the ball flight first when it is given: start direction comes mostly from the clubface at impact, and curve comes from the face relative to the swing path. Then use the strike (fat, thin, toe, heel) and what you can see.',
    `The app has this drill library (id: name, focus): ${DRILLS.map((d) => `${d.id}: ${d.name} (${d.focus})`).join('; ')}. Pick the closest one as libraryDrillId, or "none" if nothing fits.`,
    'Give exactly one fix and one drill the golfer can do in 10–20 minutes, with a simple measure out of 10. Keep the language plain and encouraging. Use metric units and Australian English.',
    'Only describe what the frames actually show. If the frames are blurry, cropped, from an unhelpful angle or do not show a golf swing, say so in observations, set confidence to low, and use filmNextTime to explain how to film it properly.',
    'Do not give medical advice. If pain is mentioned, suggest seeing a physio or a PGA professional.',
  ].join('\n');
}

export function userPrompt(clip: Pick<SwingClip, 'club' | 'angle' | 'startDirection' | 'curve' | 'strike' | 'note' | 'kind'>, h: Handedness, frameTimes: number[]): string {
  const lines = [
    clip.kind === 'video'
      ? `These are ${frameTimes.length} frames in order from one swing (times in seconds: ${frameTimes.map((t) => t.toFixed(2)).join(', ')}).`
      : 'This is a photo of the golfer’s swing or set-up.',
    `Camera angle: ${clip.angle === 'faceOn' ? 'face-on (camera facing the golfer’s chest)' : 'down-the-line (camera behind the hands, looking at the target)'}.`,
    `Club: ${clip.club || 'not given'}.`,
    `Ball flight reported: ${describeFlight(h, clip.startDirection, clip.curve)}.`,
    `Strike reported: ${clip.strike === 'unsure' ? 'not sure' : clip.strike}.`,
  ];
  if (clip.note.trim()) lines.push(`Golfer’s note: ${clip.note.trim()}`);
  lines.push('Review the swing and reply in the required JSON format.');
  return lines.join('\n');
}

export async function runSwingReview(
  apiKey: string,
  clip: SwingClip,
  frames: Frame[],
  ctx: ReviewContext,
): Promise<{ result: SwingReviewResult; model: string; inputTokens: number; outputTokens: number }> {
  const client = new Anthropic({ apiKey, dangerouslyAllowBrowser: true });
  const images = frames.map((f) => ({
    type: 'image' as const,
    source: { type: 'base64' as const, media_type: 'image/jpeg' as const, data: f.dataUrl.split(',')[1] },
  }));

  let response;
  try {
    response = await client.beta.messages.create({
      model: REVIEW_MODEL,
      max_tokens: 16000,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      thinking: { type: 'adaptive' },
      output_config: { effort: 'medium', format: { type: 'json_schema', schema: SCHEMA as unknown as Record<string, unknown> } },
      system: systemPrompt(ctx),
      messages: [
        {
          role: 'user',
          content: [...images, { type: 'text', text: userPrompt(clip, ctx.handedness, frames.map((f) => f.time)) }],
        },
      ],
    });
  } catch (e) {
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
  let result: SwingReviewResult;
  try {
    result = JSON.parse(text);
  } catch {
    throw new ReviewError('The AI coach replied in an unexpected format. Try again.');
  }
  return {
    result,
    model: response.model,
    inputTokens: response.usage.input_tokens,
    outputTokens: response.usage.output_tokens,
  };
}

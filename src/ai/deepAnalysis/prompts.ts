/**
 * Deep analysis: the two Claude calls. Everything else in the pipeline runs on the phone.
 *
 *  1. Club locator  – finds the clubhead on up to 48 gridded frames (spec section 8).
 *  2. Coach writer  – turns the measured numbers, and a few stills of the key moments, into plain-words
 *     coaching (spec section 10, upgrade design of 22 Dec 2026).
 *
 * Both use structured output (json_schema), like src/ai/swingReview.ts.
 * Source: the prompt series in docs/deep-analysis/session-prompts.md (13 Dec 2026).
 */
import type { Handedness, StageId } from '../../domain/types';
import { sides } from '../../domain/handedness';
import { getStage } from '../../domain/stages';
import { KEY_MOMENTS } from '../../domain/keyMoments';
import { DRILLS } from '../../domain/drills';

// ---------------------------------------------------------------------------------------------
// 1. Club locator
// ---------------------------------------------------------------------------------------------

/** One frame as sent to the locator. The image has a grid of its own pixels drawn on it (spec 8.2, upgrade design). */
export interface LocatorFrame {
  index: number; // position in the request, 1-based, printed on the image
  time: number; // seconds into the clip
}

export const CLUB_LOCATOR_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['frames'],
  properties: {
    frames: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['index', 'status', 'x', 'y', 'confidence'],
        properties: {
          index: { type: 'integer', description: 'The frame number printed on the image.' },
          status: {
            type: 'string',
            enum: ['visible', 'blurred', 'hidden', 'offFrame'],
            description:
              'visible: you can see the clubhead. blurred: a motion-blurred streak; give its centre. hidden: behind the golfer. offFrame: outside the picture.',
          },
          x: { type: 'number', description: 'Clubhead centre in the image’s own pixels, from its left edge. -1 if hidden or offFrame.' },
          y: { type: 'number', description: 'Clubhead centre in the image’s own pixels, from its top edge. -1 if hidden or offFrame.' },
          confidence: { type: 'string', enum: ['low', 'medium', 'high'] },
        },
      },
    },
  },
} as const;

export function clubLocatorSystemPrompt(): string {
  return [
    'You find the clubhead in still frames from one golf swing, filmed on a phone from behind the golfer.',
    'Each image is one frame. A thin yellow grid is drawn on it every 100 pixels of the image itself, counted from its top left corner, with those pixel numbers written in red along the top (x) and left edge (y). Give every position in the pixels of the image itself, and check it against the grid labels.',
    'The frame number and time are printed at the bottom of each image. Frames are in time order.',
    'The clubhead is the metal head at the far end of the shaft from the hands. It is not the grip, the hands or the shadow on the ground.',
    'For each frame give the centre of the clubhead as x and y, as precisely as you can (to about 5 pixels).',
    'If the head is motion-blurred, use status "blurred" and give the centre of the blurred head. If it is behind the golfer’s body or head, use "hidden". If it has left the picture, use "offFrame". For hidden and offFrame give x and y as -1.',
    'The clubhead moves along a smooth path, so neighbouring frames can help you decide between two candidates. But only report a position you can see in that frame; never fill a hidden frame by guessing.',
    'Return one entry for every frame you were sent, in the required JSON format.',
  ].join('\n');
}

export function clubLocatorUserPrompt(frames: LocatorFrame[], handedness: Handedness, angle: 'downTheLine' | 'faceOn', image: { width: number; height: number }): string {
  return [
    `These are ${frames.length} frames from one swing (frame: time in seconds): ${frames.map((f) => `${f.index}: ${f.time.toFixed(3)}`).join(', ')}.`,
    `Every image is ${image.width} pixels wide and ${image.height} pixels tall.`,
    `The golfer is ${handedness}-handed. Camera: ${angle === 'downTheLine' ? 'behind the golfer, roughly down the target line' : 'facing the golfer’s chest'}.`,
    'At address the clubhead rests on the ground just behind the ball. It then swings up and away, comes back down to the ball, and finishes high over the golfer’s lead shoulder.',
    'Find the clubhead in every frame and reply in the required JSON format.',
  ].join('\n');
}

// ---------------------------------------------------------------------------------------------
// 2. Coach writer
// ---------------------------------------------------------------------------------------------

/** What the coach writer is given. All numbers come from the on-phone measurement (spec 6–7). */
export interface CoachInput {
  handedness: Handedness;
  stage: StageId;
  club: string;
  ballFlight: string; // from describeFlight()
  strike: string;
  note: string;
  /** One row per check, in the order shown to the golfer. */
  checks: {
    key: CheckKey;
    label: string;
    you: string; // formatted, e.g. "1.1 s", "4 cm"
    average: string;
    pro: string;
    passed: boolean;
    confidence: 'normal' | 'low';
  }[];
  score: number; // checks passed
  timings: { backswingS: number; downswingS: number; tempo: number; pauseS: number };
}

export const CHECK_KEYS = [
  'setupBend',
  'headSteady',
  'trailKneeLoads',
  'backswingTime',
  'downswingTime',
  'tempo',
  'postureHeld',
  'hipTurnBack',
  'hipsOpenAtImpact',
] as const;
export type CheckKey = (typeof CHECK_KEYS)[number];

export const COACH_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['strongPoints', 'mainFix', 'drills', 'howToCheck', 'seen', 'styleMatch'],
  properties: {
    strongPoints: {
      type: 'array',
      minItems: 2,
      maxItems: 2,
      description: 'Two things the golfer does well, taken from checks that passed.',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['checkKey', 'title', 'text'],
        properties: {
          checkKey: { type: 'string', enum: [...CHECK_KEYS] },
          title: { type: 'string', description: 'Two to four words, e.g. "Still head".' },
          text: { type: 'string', description: 'One or two short sentences, 25 words at most, using the golfer’s number.' },
        },
      },
    },
    mainFix: {
      type: 'object',
      additionalProperties: false,
      required: ['checkKey', 'title', 'text'],
      properties: {
        checkKey: { type: 'string', enum: [...CHECK_KEYS] },
        title: { type: 'string', description: 'Five words at most, e.g. "Swing down faster".' },
        text: { type: 'string', description: 'What the numbers show and what to do, 50 words at most.' },
      },
    },
    drills: {
      type: 'array',
      minItems: 3,
      maxItems: 3,
      description: 'Three drills for next week that all work on the main fix.',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['name', 'how', 'reps', 'libraryDrillId'],
        properties: {
          name: { type: 'string', description: 'A short, memorable name.' },
          how: { type: 'string', description: 'How to do it, 25 words at most.' },
          reps: { type: 'string', description: 'Exact reps, e.g. "3 sets of 10 balls" or "2 sets of 10 swings, no ball".' },
          libraryDrillId: { type: 'string', enum: [...DRILLS.map((d) => d.id), 'none'] },
        },
      },
    },
    howToCheck: { type: 'string', description: 'How to tell it is working when they film again, with a number to beat. 30 words at most.' },
    seen: {
      type: 'array',
      maxItems: 3,
      description: 'Up to three things plain to see in the pictures that the checks do not measure, at most one of them "later". An empty list is a good answer.',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['moment', 'kind', 'title', 'text'],
        properties: {
          moment: { type: 'string', enum: [...KEY_MOMENTS], description: 'The picture it is in, by the name in quotes in front of it.' },
          kind: { type: 'string', enum: ['good', 'later'], description: 'good: worth keeping. later: something to work on after the main fix.' },
          title: { type: 'string', description: 'Five words at most, e.g. "Balanced finish".' },
          text: { type: 'string', description: 'What you see and why it matters, 30 words at most. No numbers, and lead or trail instead of left or right.' },
        },
      },
    },
    styleMatch: {
      type: 'object',
      additionalProperties: false,
      required: ['player', 'why'],
      properties: {
        player: { type: 'string', description: 'A well-known tour player whose swing timing and shape are closest, or "none".' },
        why: { type: 'string', description: 'Two short lines at most, based only on the numbers given. Empty if player is "none".' },
      },
    },
  },
} as const;

export function coachSystemPrompt(h: Handedness, stage: StageId, hasPictures = false): string {
  const s = sides(h);
  const st = getStage(stage);
  return [
    'You are a patient golf coach writing a short report for a beginner. Write so a 12-year-old can follow every word: short sentences, everyday words, no jargon. If you must use a golf word, explain it in a few words.',
    `The golfer is ${h}-handed. Their lead side is the ${s.leadSide} side and their trail side is the ${s.trailSide}. Mirror any right-handed instruction, and prefer “lead” and “trail”, or plain words like “back knee” and “front foot”, over left and right.`,
    `They are working on stage "${st.name}" (target: score under ${st.target}).`,
    `You are given nine measured checks from one swing video${hasPictures ? ', and still pictures of the same swing at its key moments' : ''}. Each check has the golfer’s number, an average player, a pro, and whether it passed. Use only these numbers${hasPictures ? ': never measure or estimate from the pictures' : ''}. Do not invent measurements or describe things you were not given.`,
    'Checks marked low confidence (the hip checks) come from a phone video and are rough. Never build the main fix on a low-confidence check alone.',
    'Strong points: pick the two passed checks that matter most for this golfer. Main fix: pick the one failed check that will help the most, preferring the one that also improves other failed checks. For example a slow downswing and a weak tempo usually come from the same habit. Give exactly one fix.',
    ...(hasPictures ? picturesPrompt(h) : ['You have no pictures, so leave "seen" empty.']),
    `Drills: three drills for next week that all work on that one fix, each with exact reps. Prefer drills from the app library when one fits (id: name, focus): ${DRILLS.map((d) => `${d.id}: ${d.name} (${d.focus})`).join('; ')}. Otherwise use "none" and describe a simple drill that needs at most a club, balls, a towel or an alignment stick.`,
    'Style match: name the well-known tour player whose swing timing and shape are closest by these numbers (for example a slow, smooth backswing with a pause at the top), and say why in two short lines. If nothing fits clearly, use "none".',
    'Use metric units and Australian English. Be encouraging and honest; do not praise a check that failed.',
    'Do not give medical advice. If the golfer’s note mentions pain or injury, say in howToCheck that they should see a physio or a PGA professional before practising.',
  ].join('\n');
}

/** How to use the stills (upgrade design, "What the coach sees"). From behind, a golfer faces the side of the picture they're named for. */
function picturesPrompt(h: Handedness): string[] {
  return [
    `The pictures are taken from behind the golfer, looking towards the target, so a ${h}-handed golfer faces the ${h} of the picture. Look at them before you write. They can help you explain the main fix, but the fix itself must rest on a failed check.`,
    '“seen” is for up to three things that are plain to see in a picture and that the nine checks do not measure, such as the grip, how the arms hang at set-up, where the club points at the top, or the balance at the finish. Use “good” for something worth keeping and “later” for something to work on after the main fix, with at most one “later”. Write no numbers or measurements there, and say lead and trail: never use the words left or right.',
    'Leave out anything you are not sure of, anything a blurred club hides, and anything a camera behind the golfer cannot show: ball position between the feet, how wide the stance is, and weight moving towards the target. An empty list is a good answer.',
    'Talk only about the swing: never about how the golfer looks (their build, clothes or face) or about anyone else in the pictures.',
  ];
}

export function coachUserPrompt(input: CoachInput): string {
  const rows = input.checks.map(
    (c) => `- ${c.key} | ${c.label} | you: ${c.you} | average player: ${c.average} | pro: ${c.pro} | ${c.passed ? 'PASSED' : 'NOT YET'}${c.confidence === 'low' ? ' | low confidence' : ''}`,
  );
  return [
    `Club: ${input.club || 'not given'}. Ball flight reported: ${input.ballFlight}. Strike reported: ${input.strike}.`,
    input.note.trim() ? `Golfer’s note: ${input.note.trim()}` : 'No note from the golfer.',
    `Score: ${input.score} of ${input.checks.length} checks passed.`,
    `Timing: backswing ${input.timings.backswingS.toFixed(2)} s, pause at the top ${input.timings.pauseS.toFixed(2)} s, downswing ${input.timings.downswingS.toFixed(2)} s, tempo ${input.timings.tempo.toFixed(1)} to 1.`,
    'Checks (key | what | you | average player | pro | result):',
    ...rows,
    'Write the report in the required JSON format.',
  ].join('\n');
}

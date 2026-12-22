import type { HcpFactor } from './handicap';
import type { CheckKey } from '../ai/deepAnalysis/prompts';
import type { CheckResults } from './deepChecks';
import type { MomentKey } from './keyMoments';
import type { Confidence, ImpactSource, Joint2D, LiveSeries, MeasureValues, Pt, SwingMeasures } from './deepMetrics';

export type Handedness = 'left' | 'right';

/** Where the tee shot finished, as you see it standing on the tee. */
export type TeeResult = 'fairway' | 'left' | 'right' | 'trouble' | 'penalty' | 'na';

export type FocusArea =
  | 'teeShot'
  | 'shortGame'
  | 'putting'
  | 'bunker'
  | 'approach'
  | 'strategy';

export type Location = 'home' | 'range' | 'shortGame' | 'course';

export type StageId = 1 | 2 | 3 | 4;

export interface HoleEntry {
  hole: number;
  par: number;
  strokes: number;
  putts: number;
  tee: TeeResult;
  /** Penalty strokes on the hole (OB, water, unplayable, lost ball). */
  penalties: number;
  /** Chips or pitches from within ~30 m of the green before reaching the green. */
  chips: number;
  /** Shots played from a greenside bunker. */
  bunkerShots: number;
}

export interface Round {
  id?: number;
  /** ISO date, yyyy-mm-dd */
  date: string;
  courseId?: number;
  courseName: string;
  holes: HoleEntry[];
  notes?: string;
}

export interface Course {
  id?: number;
  name: string;
  pars: number[]; // 18 entries
  /** Which tees the ratings are for, e.g. "Blue". */
  tees?: string;
  /** Scratch Rating for 18 holes (Golf Australia's name for Course Rating), e.g. 70.5. */
  scratchRating?: number;
  /** Slope Rating for 18 holes, 55 to 155. */
  slopeRating?: number;
  /** Stroke index of each hole, 1 = hardest. */
  strokeIndex?: number[];
}

/** A score typed in from an old scorecard, for the handicap only. */
export interface PastScore {
  id?: number;
  /** ISO date, yyyy-mm-dd */
  date: string;
  courseId?: number;
  courseName: string;
  holes: 9 | 18;
  /** Which nine, for a 9-hole score. */
  nine?: 'front' | 'back';
  score: number;
}

/** A club in the bag and how far it carries, in metres. */
export interface BagClub {
  id: string;
  name: string;
  carry: number | null;
}

/** One practice opportunity in a normal week. day: 0 = Monday … 6 = Sunday */
export interface Slot {
  day: number;
  location: Location;
  minutes: number;
}

export interface Profile {
  id: 'me';
  name: string;
  handedness: Handedness;
  typicalScore: number;
  stageReached: StageId;
  /** What the golfer says costs them most; used until rounds are logged. */
  selfReportedLeak: FocusArea;
  slots: Slot[];
  createdAt: string;
  /** Golf Australia consistency factor for the Daily Handicap; asked on the Handicap screen. */
  hcpFactor?: HcpFactor;
  bag?: BagClub[];
  /** Standing height in whole cm (120–220), for Deep analysis's scale (spec 5.2). */
  heightCm?: number;
}

export interface Drill {
  id: string;
  name: string;
  focus: FocusArea;
  locations: Location[];
  minMinutes: number;
  stages: StageId[];
  equipment: string;
  why: string;
  /** Steps may contain {leadSide} {trailSide} {sliceSide} {hookSide} tokens. */
  steps: string[];
  measure: { label: string; outOf: number; goal: number };
}

export interface PlannedSession {
  key: string; // stable id within the week
  day: number;
  location: Location;
  minutes: number;
  warmUp: string;
  drillId: string;
  focus: FocusArea;
  done: boolean;
  logId?: number;
}

export interface WeekPlan {
  weekStart: string; // yyyy-mm-dd (Monday)
  busy: boolean;
  focus: FocusArea;
  secondFocus?: FocusArea;
  sessions: PlannedSession[];
  extraDrillIds: string[];
}

export interface PracticeLog {
  id?: number;
  date: string;
  weekStart: string;
  sessionKey?: string;
  drillId: string;
  focus: FocusArea;
  minutes: number;
  score: number | null;
  outOf: number;
  note: string;
}

export type CameraAngle = 'faceOn' | 'downTheLine';
export type StartDirection = 'left' | 'straight' | 'right' | 'unsure';
export type Curve = 'left' | 'straight' | 'right' | 'unsure';
export type Strike = 'fat' | 'thin' | 'toe' | 'heel' | 'top' | 'solid' | 'unsure';

export interface SwingClip {
  id?: number;
  createdAt: string;
  kind: 'video' | 'photo';
  blob: Blob;
  mimeType: string;
  club: string;
  angle: CameraAngle;
  startDirection: StartDirection;
  curve: Curve;
  strike: Strike;
  note: string;
}

export interface SwingReviewResult {
  observations: string[];
  primaryFault: string;
  whyItMatters: string;
  oneFix: string;
  drill: { name: string; steps: string[]; measure: string };
  libraryDrillId: string;
  filmNextTime: string;
  confidence: 'low' | 'medium' | 'high';
}

export interface SwingReview {
  id?: number;
  clipId: number;
  createdAt: string;
  result: SwingReviewResult;
  model: string;
  inputTokens: number;
  outputTokens: number;
}

export interface Setting {
  key: string;
  value: string;
}

// ---------------------------------------------------------------------------------------------
// Deep analysis (spec "Data model"). Saved per clip in the version 3 `analyses` table.
// ---------------------------------------------------------------------------------------------

/** Where one of the two Claude steps stands: offline or no API key leaves it pending (spec user flow 2). */
export interface ClaudeStep {
  status: 'done' | 'pending' | 'failed';
  model: string | null;
  inputTokens: number;
  outputTokens: number;
  /** Why a pending step didn't finish, in the golfer's words (spec "Errors and edge cases": Claude errors). */
  message?: string;
}

/** One clubhead mark from Claude (spec 8.3), kept so the path can be cleaned and checked again. */
export interface ClubMark {
  /** Clip frame number and clip seconds. */
  frame: number;
  time: number;
  status: 'visible' | 'blurred' | 'hidden' | 'offFrame';
  /** Video pixels; null when hidden or off the frame. */
  pos: Pt | null;
  confidence: 'low' | 'medium' | 'high';
}

/** spec 8.4: the cleaned clubhead path, one point per clip frame, split wherever a gap is longer than 0.35 s. */
export interface ClubPath {
  marks: ClubMark[];
  segments: { startFrame: number; points: Pt[] }[];
}

/** Something Claude could see in a still of the swing that the nine checks don't measure (upgrade design): seen, not measured. */
export interface SeenNote {
  /** The still it's in. */
  moment: MomentKey;
  /** Worth keeping, or something to work on after the one fix. */
  kind: 'good' | 'later';
  title: string;
  text: string;
}

/** spec 10: Claude's coaching, saved only after it passes the checks in code. */
export interface DeepCoaching {
  strongPoints: { checkKey: CheckKey; title: string; text: string }[];
  mainFix: { checkKey: CheckKey; title: string; text: string };
  drills: { name: string; how: string; reps: string; libraryDrillId: string }[];
  howToCheck: string;
  styleMatch: { player: string; why: string };
  /** Empty when Claude looked at the stills and had nothing to add; missing when it had no stills to look at. */
  seen?: SeenNote[];
}

export interface DeepSwing {
  /** The clip frames tracked for this swing (spec 2), inclusive. */
  window: { startFrame: number; endFrame: number };
  /** Clip frame numbers of the key moments; address is the first and last frame of the address window. */
  keyFrames: SwingMeasures['frames'] & { address: [number, number] };
  times: SwingMeasures['times'];
  metrics: MeasureValues;
  checks: CheckResults;
  score: number;
  /** Smoothed 2D landmarks in video pixels, not levelled, rounded to 0.1 px: one entry per window frame, for drawing. */
  frames: Partial<Record<Joint2D, (Pt | null)[]>>;
  /** spec 11: the coach player's live numbers, one per window frame. */
  live: LiveSeries;
  /** The ball on the mat: where it sat at address, and per window frame where it was seen (null when not). */
  ball: { address: Pt | null; track: (Pt | null)[]; colour: 'yellow' | 'white' | 'tapped' | null };
  /** spec 7: the ball in the air just after impact; drawn only with 2 or more points. */
  ballFlight: { frame: number; pos: Pt }[];
  clubPath: ClubPath | null;
  impactSource: ImpactSource;
  confidence: { level: Confidence; scale: Confidence; impact: Confidence };
  /** spec 5.1: how the height in pixels was found. */
  scaleMethod: 'upright' | 'legs' | 'both';
}

export interface DeepAnalysis {
  id?: number;
  clipId: number;
  createdAt: string;
  /** Raised whenever a step changes what it finds or writes, so older results can be told apart. */
  pipelineVersion: number;
  inputs: { heightCm: number; handedness: Handedness; fps: number; frameSize: { width: number; height: number } };
  swings: DeepSwing[];
  /** spec 10: for the best swing; null while pending, or when Claude's answer failed the checks twice. */
  coaching: DeepCoaching | null;
  /** spec 8: marking the club (step 4). */
  club: ClaudeStep;
  /** spec 10: writing the coaching (step 6). */
  coach: ClaudeStep;
  /** What the two Claude calls cost, in US cents (spec "Cost and time"). */
  costCents: number;
  /**
   * The results this run was going to replace, kept while it waits for Claude (deepRuns.ts): a run that
   * stops at the spend limit or loses the signal must not cost the golfer the coaching they had.
   */
  earlier?: DeepAnalysis;
}

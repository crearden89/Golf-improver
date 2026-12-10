import type { HcpFactor } from './handicap';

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

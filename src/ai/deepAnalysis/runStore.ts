/**
 * The Deep analysis run, kept outside React (spec "User flow" 2). The button that starts it and
 * the page that shows its progress are different screens, the golfer may look at another screen
 * while it runs, and React's development mode starts effects twice: so the run is started by a
 * tap, never by an effect, and screens only watch it. One run at a time.
 */
import type { DeepAnalysis } from '../../domain/types';
import type { Pt } from '../../domain/deepMetrics';
import { ReviewError } from '../reviewMeta';
import type { BallPrompt, RunInput, RunProgress } from './run';

export type RunStatus =
  | { kind: 'running'; progress: RunProgress }
  /** spec 7: waiting for the golfer to tap the ball (or skip). */
  | { kind: 'ball'; progress: RunProgress; prompt: BallPrompt }
  | { kind: 'error'; message: string };

export interface RunDeps {
  run(): Promise<(input: RunInput) => Promise<DeepAnalysis>>;
  save(analysis: DeepAnalysis): Promise<number>;
  /** The Claude key saved in Settings, read when a run starts; it never leaves this phone except to Claude. */
  apiKey(): Promise<string | null>;
}

// Loaded when a run starts, so the clip screen stays small (like the AI coach review's import).
const DEFAULT_DEPS: RunDeps = {
  run: () => import('./run').then((m) => m.runDeepAnalysis),
  save: (a) => import('../../db/actions').then((m) => m.saveAnalysis(a)),
  apiKey: () => import('../../db/db').then(async (m) => (await m.getSetting('anthropicApiKey')) ?? null),
};

const statuses = new Map<number, RunStatus>();
const listeners = new Set<() => void>();
interface ActiveRun {
  clipId: number;
  controller: AbortController;
  answer: ((tap: Pt | null) => void) | null;
}
let active: ActiveRun | null = null;

function notify() {
  for (const l of listeners) l();
}
function set(clipId: number, status: RunStatus | undefined) {
  if (status) statuses.set(clipId, status);
  else statuses.delete(clipId);
  notify();
}

/** For useSyncExternalStore. */
export function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** The run's state for a clip; undefined when nothing is running and nothing went wrong. */
export function runStatus(clipId: number): RunStatus | undefined {
  return statuses.get(clipId);
}

/** The clip being analysed now, or null. */
export function activeRunClipId(): number | null {
  return active?.clipId ?? null;
}

/** Start a run in the background; false when another is already running. It saves its result when done. */
export function startDeepRun(input: Omit<RunInput, 'apiKey' | 'signal' | 'onProgress' | 'askForBall'>, deps: RunDeps = DEFAULT_DEPS): boolean {
  if (active) return false;
  const clipId = input.clip.id;
  const run: ActiveRun = { clipId, controller: new AbortController(), answer: null };
  const { signal } = run.controller;
  active = run;
  let progress: RunProgress = { step: 'find' };
  set(clipId, { kind: 'running', progress });

  void (async () => {
    try {
      const runDeepAnalysis = await deps.run();
      // No key (or a settings read that fails) only means the Claude steps wait for Finish when online.
      const apiKey = await deps.apiKey().catch(() => null);
      const analysis = await runDeepAnalysis({
        ...input,
        apiKey,
        signal,
        onProgress: (p) => {
          progress = p;
          if (!signal.aborted) set(clipId, { kind: 'running', progress: p });
        },
        askForBall: (prompt) =>
          new Promise<Pt | null>((resolve) => {
            if (signal.aborted) return resolve(null);
            run.answer = (tap) => {
              run.answer = null;
              if (!signal.aborted) set(clipId, { kind: 'running', progress });
              resolve(tap);
            };
            set(clipId, { kind: 'ball', progress, prompt });
          }),
      });
      await deps.save(analysis);
      set(clipId, undefined);
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') set(clipId, undefined);
      else set(clipId, { kind: 'error', message: e instanceof ReviewError ? e.message : `Something went wrong: ${(e as Error).message}` });
    } finally {
      if (active === run) active = null;
      notify();
    }
  })();
  return true;
}

/** spec 7: the golfer's tap on the ball, in frame pixels, or null to skip. */
export function answerBall(tap: Pt | null): void {
  active?.answer?.(tap);
}

/** Stop the run (spec "Cost and time": allow Cancel). Nothing is saved. */
export function cancelDeepRun(): void {
  if (!active) return;
  active.controller.abort();
  active.answer?.(null);
}

/** Forget a run's error once the golfer has seen it. */
export function clearRunStatus(clipId: number): void {
  if (statuses.get(clipId)?.kind === 'error') set(clipId, undefined);
}

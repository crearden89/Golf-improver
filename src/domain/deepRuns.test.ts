import { describe, expect, it } from 'vitest';
import type { ClaudeStep, ClubPath, DeepAnalysis } from './types';
import { replaceResults, resultsToShow } from './deepRuns';

const DONE: ClaudeStep = { status: 'done', model: 'claude-test', inputTokens: 9000, outputTokens: 3000 };
const WAITING: ClaudeStep = { status: 'pending', model: null, inputTokens: 0, outputTokens: 0, message: 'You’ve reached the monthly spend limit.' };
/** Coaching that didn't match the numbers twice (spec 10), and a swing Claude was never asked about. */
const UNCHECKED: ClaudeStep = { status: 'failed', model: 'claude-test', inputTokens: 5000, outputTokens: 2000, message: 'Claude’s coaching didn’t match your numbers.' };
const NOT_ASKED: ClaudeStep = { status: 'failed', model: null, inputTokens: 0, outputTokens: 0, message: 'Every check passed.' };
const line: ClubPath = { marks: [], segments: [{ startFrame: 10, points: [[500, 900]] }] };
/** A run on this day in December, with whatever Claude finished in it. */
const run = (day: number, club: ClaudeStep, coach: ClaudeStep) =>
  ({
    id: day,
    clipId: 7,
    createdAt: `2026-12-${day}T05:00:00.000Z`,
    swings: [{ score: 3, clubPath: null }, { score: 5, clubPath: club.status === 'done' ? line : null }],
    coaching: coach.status === 'done' ? { howToCheck: `Written on the ${day}th.` } : null,
    club,
    coach,
  }) as unknown as DeepAnalysis;

describe('running again: the results a swing shows (spec "User flow" 4, upgrade design)', () => {
  it('replaces the earlier results when Claude has finished', () => {
    const saved = replaceResults(run(22, DONE, DONE), run(13, DONE, DONE));
    expect(saved).toEqual(run(22, DONE, DONE));
    expect(resultsToShow(saved)).toEqual(run(22, DONE, DONE));
  });

  it('keeps showing the earlier results while Claude still has something to do that they already have', () => {
    for (const [club, coach] of [
      [WAITING, WAITING],
      [DONE, WAITING],
      [WAITING, DONE],
    ]) {
      const saved = replaceResults(run(22, club, coach), run(13, DONE, DONE));
      expect(saved).toEqual({ ...run(22, club, coach), earlier: run(13, DONE, DONE) });
      expect(resultsToShow(saved)).toEqual(run(13, DONE, DONE));
    }
  });

  it('lets them go once the last step is in, not before', () => {
    const waiting = replaceResults(run(22, WAITING, WAITING), run(13, DONE, DONE));
    const half = replaceResults({ ...waiting, ...run(22, DONE, WAITING) }, waiting);
    expect(resultsToShow(half)).toEqual(run(13, DONE, DONE));
    const finished = replaceResults({ ...half, ...run(22, DONE, DONE) }, half);
    expect(finished).toEqual(run(22, DONE, DONE));
    expect('earlier' in finished).toBe(false);
  });

  it('keeps nothing when the earlier results don’t have what the new run is waiting for', () => {
    expect(replaceResults(run(22, WAITING, WAITING), undefined)).toEqual(run(22, WAITING, WAITING));
    // Numbers only, both times: the newer numbers.
    expect(replaceResults(run(22, WAITING, WAITING), run(13, WAITING, WAITING))).toEqual(run(22, WAITING, WAITING));
    // The new run has the coaching; neither has the club line.
    expect(replaceResults(run(22, WAITING, DONE), run(13, WAITING, DONE))).toEqual(run(22, WAITING, DONE));
    // The new run has the club line; neither has the coaching.
    expect(replaceResults(run(22, DONE, WAITING), run(13, DONE, WAITING))).toEqual(run(22, DONE, WAITING));
  });

  it('keeps them when the new coaching didn’t check out, and leaves the new run waiting so Claude can write it again', () => {
    const saved = replaceResults(run(22, DONE, UNCHECKED), run(13, DONE, DONE));
    expect(resultsToShow(saved)).toEqual(run(13, DONE, DONE));
    expect(saved.club).toEqual(DONE);
    // What it cost and why it stopped stay with it.
    expect(saved.coach).toEqual({ ...UNCHECKED, status: 'pending' });
  });

  it('lets a run without coaching replace them when there was none to lose, or none to write', () => {
    expect(replaceResults(run(22, DONE, UNCHECKED), run(13, DONE, WAITING))).toEqual(run(22, DONE, UNCHECKED));
    expect(replaceResults(run(22, DONE, NOT_ASKED), run(13, DONE, DONE))).toEqual(run(22, DONE, NOT_ASKED));
  });

  it('never keeps a run inside itself when finishing it fails again', () => {
    const first = run(22, DONE, WAITING);
    expect(replaceResults(first, first)).toEqual(first);
  });

  it('keeps the finished results, not the unfinished run in between, when run twice', () => {
    const second = replaceResults(run(20, DONE, WAITING), run(13, DONE, DONE));
    const third = replaceResults(run(22, WAITING, WAITING), second);
    expect(third).toEqual({ ...run(22, WAITING, WAITING), earlier: run(13, DONE, DONE) });
  });

  it('shows a finished run even with earlier results still inside it, as a version of the app that doesn’t know about them would leave it', () => {
    const finishedElsewhere = { ...run(22, DONE, DONE), earlier: run(13, DONE, DONE) };
    expect(resultsToShow(finishedElsewhere)).toBe(finishedElsewhere);
    expect(replaceResults(run(23, WAITING, WAITING), finishedElsewhere).earlier).toEqual(run(22, DONE, DONE));
  });
});

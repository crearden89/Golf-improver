import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db/db';
import type { DeepAnalysis, Profile, SwingClip } from '../domain/types';
import { resultsToShow } from '../domain/deepRuns';
import { Button, Page } from '../components/ui';
import { RunningHead } from '../components/RunningHead';
import { ReportSheet } from '../components/ReportSheet';
import { reportModel } from '../components/report';

/** A4 in CSS pixels (96 to the inch): the sheet is laid out at full size and scaled to the screen. */
const SHEET_W_PX = (210 / 25.4) * 96;
const SHEET_H_PX = (297 / 25.4) * 96;
/**
 * The coaching text's size, and the smallest it may shrink to so long coaching still fits (spec 12: one page).
 * 8 px is where the longest coaching the checker lets through (a fifth over every word limit, in long
 * words) still fits; nearer the limits it stays at 9 px or more.
 */
const COACH_TEXT_PX = 12;
const MIN_COACH_TEXT_PX = 8;

/** spec 12: the one-page player report for a swing's deep analysis, to save as a PDF. */
export default function SwingReport() {
  const { id } = useParams();
  const clipId = Number(id);
  const clip = useLiveQuery(() => db.clips.get(clipId).then((c) => c ?? null), [clipId]);
  const profile = useLiveQuery(() => db.profile.get('me').then((p) => p ?? null));
  const analysis = useLiveQuery(() => db.analyses.where('clipId').equals(clipId).first().then((a) => a ?? null), [clipId]);

  if (clip === undefined || profile === undefined || analysis === undefined) return <Page title="Player report">Loading…</Page>;
  if (!clip || !profile) return <Page title="Player report">Swing not found.</Page>;
  if (!analysis)
    return (
      <Page title="Player report">
        <p>
          No deep analysis for this swing yet.{' '}
          <Link to={`/swing/${clipId}`} className="font-semibold text-course underline underline-offset-2">
            Back to the swing
          </Link>
        </p>
      </Page>
    );
  return <Report clip={clip} profile={profile} analysis={resultsToShow(analysis)} />;
}

function Report({ clip, profile, analysis }: { clip: SwingClip; profile: Profile; analysis: DeepAnalysis }) {
  // Kept while the data stays the same, so the stills aren't captured again on every render.
  const model = useMemo(() => reportModel(analysis, profile, clip), [analysis, profile, clip]);
  const sheetRef = useRef<HTMLElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);
  const [stills, setStills] = useState<'drawing' | 'ready' | 'failed'>('drawing');

  // Browsers name the saved PDF after the page title.
  useEffect(() => {
    const before = document.title;
    document.title = model.fileTitle;
    return () => {
      document.title = before;
    };
  }, [model.fileTitle]);

  // The sheet keeps its A4 size and is shrunk to the screen's width; it prints at full size.
  useLayoutEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap) return;
    const fit = () => setScale(Math.min(1, wrap.clientWidth / SHEET_W_PX));
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(wrap);
    return () => observer.disconnect();
  }, []);

  // spec 12: the whole report fits on one A4 page. Coaching longer than the prompt asks for
  // (it sets word limits Claude doesn't always keep) gets smaller type until it fits. Coaching far
  // over the limits never gets here: validateCoaching sends it back.
  const coachingKey = JSON.stringify(model.coaching);
  useLayoutEffect(() => {
    const sheet = sheetRef.current;
    if (!sheet) return;
    const fit = () => {
      let px = COACH_TEXT_PX;
      sheet.style.setProperty('--coach-text', `${px}px`);
      while (sheet.scrollHeight > sheet.clientHeight + 1 && px > MIN_COACH_TEXT_PX) {
        px -= 0.5;
        sheet.style.setProperty('--coach-text', `${px}px`);
      }
    };
    fit();
    // Again once the fonts have loaded: a stand-in font takes a different amount of room.
    let live = true;
    void document.fonts?.ready.then(() => {
      if (live) fit();
    });
    return () => {
      live = false;
    };
  }, [coachingKey]);

  const note =
    stills === 'drawing'
      ? 'Drawing the stills…'
      : stills === 'failed'
        ? 'We couldn’t draw the stills on this phone. The rest of the report is ready.'
        : 'One A4 page. On iPhone, pick Save to Files in the screen that opens.';

  return (
    <div className="report-screen mx-auto max-w-3xl px-4 pb-32 pt-2">
      <div className="print:hidden">
        <RunningHead />
        <header className="mt-3 flex items-end justify-between gap-2 border-b-2 border-ink pb-1.5">
          <h1 className="font-display text-[2.5rem] font-bold uppercase leading-[0.95] tracking-tight text-ink">Player report</h1>
          <Link
            to={`/swing/${clip.id}/analysis`}
            className="caps inline-flex min-h-11 items-center text-[0.85rem] text-course underline underline-offset-4"
          >
            Back to the analysis
          </Link>
        </header>
        <div className="mt-4">
          {/* spec 12: Save report as PDF calls window.print(). Waits for the stills, so the PDF has them. */}
          <Button className="w-full" disabled={stills === 'drawing'} onClick={() => window.print()}>
            Save report as PDF
          </Button>
          <p aria-live="polite" className="mt-1.5 text-sm text-pencil">
            {note}
          </p>
        </div>
      </div>
      <div ref={wrapRef} className="report-wrap mt-4 overflow-hidden rounded-[4px]" style={{ height: SHEET_H_PX * scale }}>
        <div className="report-scale origin-top-left" style={{ width: SHEET_W_PX, transform: `scale(${scale})` }}>
          <ReportSheet model={model} blob={clip.blob} analysis={analysis} sheetRef={sheetRef} onStills={setStills} />
        </div>
      </div>
    </div>
  );
}

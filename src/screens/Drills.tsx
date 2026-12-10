import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db/db';
import { DRILLS } from '../domain/drills';
import { FOCUS_LABEL } from '../domain/focus';
import { LOCATION_LABEL } from '../domain/planner';
import type { FocusArea } from '../domain/types';
import { Page, Pill } from '../components/ui';
import { IconChevronRight } from '../components/icons';

const AREAS: FocusArea[] = ['putting', 'shortGame', 'teeShot', 'approach', 'bunker', 'strategy'];

export default function Drills() {
  const profile = useLiveQuery(() => db.profile.get('me'));
  const [area, setArea] = useState<FocusArea | 'all'>('all');
  const [myStage, setMyStage] = useState(true);
  if (!profile) return null;
  const list = DRILLS.filter((d) => (area === 'all' || d.focus === area) && (!myStage || d.stages.includes(profile.stageReached)));

  return (
    <Page title="Practice drills">
      <div className="space-y-3">
        <p className="text-pencil">Your weekly sessions are on the Today screen. Use these for extra practice.</p>
        <div className="flex gap-1.5 overflow-x-auto pb-1" role="group" aria-label="Filter by area">
          {(['all', ...AREAS] as const).map((a) => (
            <button
              key={a}
              type="button"
              aria-pressed={area === a}
              onClick={() => setArea(a)}
              className={`min-h-11 shrink-0 rounded-[4px] border-[1.5px] px-3 font-display text-base font-semibold uppercase tracking-wide ${
                area === a ? 'border-ink bg-ink text-paper' : 'border-rule-strong bg-paper-light/60 text-ink active:bg-paper-deep'
              }`}
            >
              {a === 'all' ? 'All' : FOCUS_LABEL[a]}
            </button>
          ))}
        </div>
        <label className="flex min-h-11 items-center gap-3">
          <input type="checkbox" className="h-5 w-5 accent-course" checked={myStage} onChange={(e) => setMyStage(e.target.checked)} />
          Only drills for my stage
        </label>
      </div>

      {list.length === 0 ? (
        <p className="text-pencil">No drills match that filter.</p>
      ) : (
        <ul className="divide-y divide-ink/15 border-y-[1.5px] border-ink">
          {list.map((d) => (
            <li key={d.id}>
              <Link to={`/practice/drill/${d.id}`} className="flex items-center gap-3 py-3 active:bg-paper-deep">
                <span className="min-w-0 flex-1">
                  <span className="flex items-baseline justify-between gap-2">
                    <span className="font-display text-xl font-bold uppercase leading-tight tracking-wide">{d.name}</span>
                    <span className="caps shrink-0 text-[0.8rem] text-pencil">{d.minMinutes}+ min</span>
                  </span>
                  <span className="mt-0.5 block text-sm text-pencil">{d.why}</span>
                  <span className="mt-1.5 flex flex-wrap gap-1">
                    <Pill tone="course">{FOCUS_LABEL[d.focus]}</Pill>
                    {d.locations.map((l) => (
                      <Pill key={l}>{LOCATION_LABEL[l]}</Pill>
                    ))}
                  </span>
                </span>
                <IconChevronRight className="shrink-0 text-xl text-pencil" />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Page>
  );
}

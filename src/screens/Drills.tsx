import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db/db';
import { DRILLS } from '../domain/drills';
import { FOCUS_LABEL } from '../domain/focus';
import { LOCATION_LABEL } from '../domain/planner';
import type { FocusArea } from '../domain/types';
import { Card, Page, Pill } from '../components/ui';

const AREAS: FocusArea[] = ['putting', 'shortGame', 'teeShot', 'approach', 'bunker', 'strategy'];

export default function Drills() {
  const profile = useLiveQuery(() => db.profile.get('me'));
  const [area, setArea] = useState<FocusArea | 'all'>('all');
  const [myStage, setMyStage] = useState(true);
  if (!profile) return null;
  const list = DRILLS.filter((d) => (area === 'all' || d.focus === area) && (!myStage || d.stages.includes(profile.stageReached)));

  return (
    <Page title="Practice drills">
      <p className="text-stone-600">Your weekly sessions are on the Today screen. Use these for extra practice.</p>
      <div className="flex gap-2 overflow-x-auto pb-1" role="group" aria-label="Filter by area">
        {(['all', ...AREAS] as const).map((a) => (
          <button
            key={a}
            type="button"
            aria-pressed={area === a}
            onClick={() => setArea(a)}
            className={`min-h-11 shrink-0 rounded-full px-3 text-sm font-semibold ring-1 ${
              area === a ? 'bg-fairway-800 text-white ring-fairway-800' : 'bg-white ring-stone-300'
            }`}
          >
            {a === 'all' ? 'All' : FOCUS_LABEL[a]}
          </button>
        ))}
      </div>
      <label className="flex items-center gap-2 text-sm text-stone-700">
        <input type="checkbox" className="h-5 w-5" checked={myStage} onChange={(e) => setMyStage(e.target.checked)} />
        Only drills for my stage
      </label>
      <div className="space-y-3">
        {list.map((d) => (
          <Link key={d.id} to={`/practice/drill/${d.id}`} className="block">
            <Card>
              <div className="flex items-start justify-between gap-2">
                <p className="font-semibold">{d.name}</p>
                <Pill>{d.minMinutes}+ min</Pill>
              </div>
              <p className="mt-1 text-sm text-stone-600">{d.why}</p>
              <div className="mt-2 flex flex-wrap gap-1">
                <Pill tone="course">{FOCUS_LABEL[d.focus]}</Pill>
                {d.locations.map((l) => (
                  <Pill key={l}>{LOCATION_LABEL[l]}</Pill>
                ))}
              </div>
            </Card>
          </Link>
        ))}
        {list.length === 0 && <p className="text-stone-500">No drills match that filter.</p>}
      </div>
    </Page>
  );
}

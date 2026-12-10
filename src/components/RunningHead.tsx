import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db/db';
import { isoWeek } from '../domain/planner';
import { getStage } from '../domain/stages';
import { APP_NAME } from '../brand';

/** The small printed line across the top of every page: "WK 50 · STAGE 1 · BREAK 100". */
export function RunningHead() {
  const profile = useLiveQuery(() => db.profile.get('me'));
  const [week] = useState(() => isoWeek(new Date()));
  const stage = profile ? getStage(profile.stageReached) : null;
  return (
    <div className="caps flex items-baseline justify-between gap-3 border-b border-ink/30 pb-1 text-[0.8rem] text-pencil">
      <span className="truncate">
        Wk {week}
        {stage && ` · Stage ${stage.id} · ${stage.name}`}
      </span>
      <span className="shrink-0">{APP_NAME}</span>
    </div>
  );
}

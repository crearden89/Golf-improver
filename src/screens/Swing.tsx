import { Link } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db/db';
import { LinkButton, Card, H2, Page, Pill } from '../components/ui';
import { ANGLE_LABEL, ClipThumb } from '../components/media';
import { IconPlus } from '../components/icons';
import { fmtShort } from '../format';

export default function Swing() {
  const clips = useLiveQuery(() => db.clips.orderBy('createdAt').reverse().toArray(), []);
  const reviewed = useLiveQuery(async () => new Set((await db.reviews.toArray()).map((r) => r.clipId)), []);
  return (
    <Page title="Swing">
      <LinkButton to="/swing/new" className="w-full">
        <IconPlus className="text-xl" /> Add a swing video or photo
      </LinkButton>
      <Card>
        <H2>How to film it</H2>
        <ul className="list-disc space-y-1.5 pl-5 marker:text-pencil">
          <li>Phone at hip height, about 3 m away, in landscape or portrait. Use slow-mo if your phone has it.</li>
          <li>
            <strong>Face-on:</strong> camera facing your chest, ball in the middle of the frame.
          </li>
          <li>
            <strong>Down the line:</strong> camera behind your hands, pointing at the target.
          </li>
          <li>Trim to one swing (2–5 seconds) so it uploads fast and stays small on your phone.</li>
        </ul>
      </Card>
      {clips && clips.length > 1 && (
        <LinkButton to="/swing/compare" variant="secondary" className="w-full">
          Compare two swings side by side
        </LinkButton>
      )}
      {clips && clips.length > 0 && (
        <div className="grid grid-cols-2 gap-3">
          {clips.map((c) => (
            <Link key={c.id} to={`/swing/${c.id}`} className="block rounded-[4px] border-[1.5px] border-ink bg-paper-light/70 p-1.5 active:bg-paper-deep">
              <ClipThumb clip={c} className="aspect-[3/4] w-full rounded-[2px]" />
              <div className="space-y-1 px-0.5 pt-1.5">
                <p className="font-display text-lg font-semibold uppercase leading-tight tracking-wide">{c.club}</p>
                <p className="text-sm text-pencil">{fmtShort(c.createdAt)}</p>
                <div className="flex flex-wrap gap-1">
                  <Pill>{ANGLE_LABEL[c.angle]}</Pill>
                  {reviewed?.has(c.id!) && <Pill tone="course">Reviewed</Pill>}
                </div>
              </div>
            </Link>
          ))}
        </div>
      )}
      {clips?.length === 0 && <p className="-rotate-1 text-center font-hand text-2xl text-pencil">No swings yet. Film one next time you practise.</p>}
    </Page>
  );
}

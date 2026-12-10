import { Link } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db/db';
import { LinkButton, Card, H2, Page, Pill } from '../components/ui';
import { ANGLE_LABEL, ClipThumb } from '../components/media';
import { fmtShort } from '../format';

export default function Swing() {
  const clips = useLiveQuery(() => db.clips.orderBy('createdAt').reverse().toArray(), []);
  const reviewed = useLiveQuery(async () => new Set((await db.reviews.toArray()).map((r) => r.clipId)), []);
  return (
    <Page title="Swing">
      <LinkButton to="/swing/new" className="w-full">+ Add a swing video or photo</LinkButton>
      <Card>
        <H2>How to film it</H2>
        <ul className="list-disc space-y-1 pl-5 text-sm text-stone-700">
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
        <LinkButton to="/swing/compare" variant="secondary" className="w-full">Compare two swings side by side</LinkButton>
      )}
      <div className="grid grid-cols-2 gap-3">
        {clips?.map((c) => (
          <Link key={c.id} to={`/swing/${c.id}`} className="overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-stone-200">
            <ClipThumb clip={c} className="aspect-[3/4] w-full" />
            <div className="space-y-1 p-2">
              <p className="text-sm font-semibold">
                {c.club} · {fmtShort(c.createdAt)}
              </p>
              <div className="flex flex-wrap gap-1">
                <Pill>{ANGLE_LABEL[c.angle]}</Pill>
                {reviewed?.has(c.id!) && <Pill tone="course">Reviewed</Pill>}
              </div>
            </div>
          </Link>
        ))}
      </div>
      {clips?.length === 0 && <p className="text-center text-stone-500">No swings yet.</p>}
    </Page>
  );
}

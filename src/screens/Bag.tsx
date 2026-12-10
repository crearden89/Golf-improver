import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db/db';
import { DEFAULT_BAG, MAX_CLUBS, bagRows, readBagRows, type BagRow } from '../domain/bag';
import type { BagClub } from '../domain/types';
import { Button, Label, Page, inputClass } from '../components/ui';
import { IconCross, IconPlus, IconTick } from '../components/icons';

export default function Bag() {
  const profile = useLiveQuery(() => db.profile.get('me'));
  if (!profile) return null;
  return <BagEditor initial={profile.bag ?? DEFAULT_BAG} />;
}

let added = 0;

/** Each change is saved when you leave the box, so there's no save button to forget. */
function BagEditor({ initial }: { initial: BagClub[] }) {
  const navigate = useNavigate();
  const location = useLocation();
  const [rows, setRows] = useState<BagRow[]>(() => bagRows(initial));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saved, setSaved] = useState(false);
  const [fresh, setFresh] = useState<string | null>(null);

  async function save(next: BagRow[]): Promise<boolean> {
    const read = readBagRows(next);
    setErrors(read.errors);
    if (Object.keys(read.errors).length > 0) {
      setSaved(false);
      return false;
    }
    await db.profile.update('me', { bag: read.bag });
    setSaved(true);
    return true;
  }

  const edit = (id: string, patch: Partial<BagRow>) => {
    setRows(rows.map((r) => (r.id === id ? { ...r, ...patch } : r)));
    setSaved(false);
  };
  const remove = (id: string) => {
    const next = rows.filter((r) => r.id !== id);
    setRows(next);
    void save(next);
  };
  const add = () => {
    const id = `club-${Date.now().toString(36)}-${added++}`;
    setRows([...rows, { id, name: '', carry: '' }]);
    setFresh(id);
    setSaved(false);
  };
  const reset = async () => {
    if (!confirm('Put back the standard 13 clubs? Any carries you’ve saved will be cleared.')) return;
    const next = bagRows(DEFAULT_BAG);
    setRows(next);
    await save(next);
  };
  const done = async () => {
    if (!(await save(rows))) return;
    if (location.key === 'default') navigate('/settings');
    else navigate(-1);
  };

  return (
    <Page title="Your bag">
      <div className="space-y-2">
        <p>Carries in metres: your average, not your best shot. Leave a club blank until you know it.</p>
        <p className="text-sm text-pencil">The hole page uses these to pick a club. The “Know your carry numbers” drill finds them.</p>
      </div>

      <section aria-label="Clubs">
        <div className="flex items-baseline justify-between border-b-[1.5px] border-ink pb-1">
          <Label>Club</Label>
          <Label className="mr-[4.25rem]">Carry</Label>
        </div>
        <ul className="divide-y divide-ink/15">
          {rows.map((r, i) => {
            const label = r.name.trim() || `Club ${i + 1}`;
            return (
              <li key={r.id} className="py-2">
                <div className="flex items-center gap-2">
                  <div className="min-w-0 flex-1">
                    <input
                      aria-label={`Club ${i + 1}: name`}
                      className={inputClass}
                      value={r.name}
                      placeholder="Club name"
                      autoFocus={r.id === fresh}
                      autoCapitalize="off"
                      autoCorrect="off"
                      autoComplete="off"
                      spellCheck={false}
                      onChange={(e) => edit(r.id, { name: e.target.value })}
                      onBlur={() => void save(rows)}
                    />
                  </div>
                  <div className="w-[4.75rem] shrink-0">
                    <input
                      aria-label={`${label}: carry in metres`}
                      aria-invalid={errors[r.id] ? true : undefined}
                      className={`${inputClass} text-right tabular-nums`}
                      inputMode="numeric"
                      pattern="[0-9]*"
                      value={r.carry}
                      placeholder="–"
                      autoComplete="off"
                      autoCorrect="off"
                      autoCapitalize="off"
                      spellCheck={false}
                      onChange={(e) => edit(r.id, { carry: e.target.value })}
                      onBlur={() => void save(rows)}
                    />
                  </div>
                  <span aria-hidden className="w-3 shrink-0 text-pencil">
                    m
                  </span>
                  <button
                    type="button"
                    aria-label={`Take the ${label} out of the bag`}
                    onClick={() => remove(r.id)}
                    className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[4px] text-xl text-mark active:bg-paper-deep"
                  >
                    <IconCross />
                  </button>
                </div>
                {errors[r.id] && (
                  <p role="alert" className="mt-1 text-sm text-mark">
                    {errors[r.id]}
                  </p>
                )}
              </li>
            );
          })}
        </ul>
        <p className="mt-1 text-sm text-pencil">
          {rows.length} of {MAX_CLUBS} clubs. The rules allow 14.
        </p>
      </section>

      <div className="space-y-2">
        <Button variant="secondary" className="w-full" onClick={add} disabled={rows.length >= MAX_CLUBS}>
          <IconPlus className="text-xl" /> Add a club
        </Button>
        <p role="status" className="flex min-h-7 items-center justify-center gap-1.5 text-sm text-course">
          {saved && (
            <>
              <IconTick className="text-lg" /> Saved on this phone
            </>
          )}
        </p>
        <Button className="w-full" onClick={done}>
          Done
        </Button>
        <Button variant="ghost" className="w-full" onClick={reset}>
          Back to the standard set
        </Button>
      </div>
    </Page>
  );
}

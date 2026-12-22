import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, getSetting, setSetting } from '../db/db';
import { useHandicap } from '../db/useHandicap';
import { rebuildPlan } from '../db/actions';
import { downloadBlob, downloadText, exportBackup, importBackup } from '../db/backup';
import { weekStartOf } from '../domain/planner';
import { STAGES } from '../domain/stages';
import { FOCUS_LABEL } from '../domain/focus';
import type { FocusArea, Handedness, Profile, Slot, StageId } from '../domain/types';
import { Button, Card, Field, H2, Page, Pill, Segmented, inputClass } from '../components/ui';
import { SlotEditor } from '../components/SlotEditor';
import { IconChevronRight, IconTick } from '../components/icons';
import { isoDate } from '../domain/planner';
import { plural } from '../format';

export default function Settings() {
  const profile = useLiveQuery(() => db.profile.get('me'));
  if (!profile) return null;
  return (
    <Page title="Settings">
      <BookCard />
      <WeekCard profile={profile} />
      <AboutCard profile={profile} />
      <ApiKeyCard />
      <BackupCard />
    </Page>
  );
}

/** Like the contents page of the book: the records kept alongside the plan. */
function BookCard() {
  const hcp = useHandicap();
  const courseCount = useLiveQuery(() => db.courses.count(), []);
  const bag = useLiveQuery(() => db.profile.get('me').then((p) => p?.bag ?? null), []);
  const index = hcp?.record.index ?? null;
  const carries = bag ? bag.filter((c) => c.carry !== null).length : 0;
  return (
    <Card>
      <H2>Your book</H2>
      <ul className="divide-y divide-ink/15">
        <ContentsLine to="/handicap" label="Handicap" note={<Pill tone="mark">Unofficial</Pill>} value={index !== null ? index.toFixed(1) : 'Not yet'} />
        <ContentsLine to="/courses" label="Courses" value={courseCount === undefined ? '' : plural(courseCount, 'course')} />
        <ContentsLine to="/bag" label="Your bag" value={carries > 0 ? plural(carries, 'carry', 'carries') : 'No carries yet'} />
      </ul>
    </Card>
  );
}

function ContentsLine({ to, label, value, note }: { to: string; label: string; value: string; note?: ReactNode }) {
  return (
    <li>
      <Link to={to} className="flex min-h-12 items-center gap-2 py-1.5 active:bg-paper-deep">
        <span className="font-display text-lg font-semibold uppercase tracking-wide">{label}</span>
        {note}
        <span aria-hidden className="leader" />
        <span className="shrink-0 font-display text-lg font-semibold tabular-nums">{value}</span>
        <IconChevronRight className="shrink-0 text-xl text-pencil" />
      </Link>
    </li>
  );
}

function WeekCard({ profile }: { profile: Profile }) {
  const [slots, setSlots] = useState<Slot[]>(profile.slots);
  const [saved, setSaved] = useState(false);
  return (
    <Card>
      <H2>Your realistic week</H2>
      <SlotEditor slots={slots} onChange={(s) => (setSlots(s), setSaved(false))} />
      <Button
        className="mt-3 w-full"
        disabled={slots.length === 0}
        onClick={async () => {
          await db.profile.update('me', { slots });
          await rebuildPlan(weekStartOf(new Date()));
          setSaved(true);
        }}
      >
        {saved ? (
          <>
            <IconTick className="text-xl" /> Saved. This week’s plan is updated
          </>
        ) : (
          'Save and update this week’s plan'
        )}
      </Button>
    </Card>
  );
}

function AboutCard({ profile }: { profile: Profile }) {
  const save = async (p: Partial<Profile>) => {
    await db.profile.update('me', p);
    await rebuildPlan(weekStartOf(new Date()));
  };
  return (
    <Card>
      <H2>About you</H2>
      <Field label="First name">
        <input
          className={inputClass}
          defaultValue={profile.name}
          autoComplete="given-name"
          autoCapitalize="words"
          autoCorrect="off"
          spellCheck={false}
          onBlur={(e) => db.profile.update('me', { name: e.target.value.trim() })}
        />
      </Field>
      <Segmented<Handedness>
        label="Swing"
        value={profile.handedness}
        cols={2}
        onChange={(v) => save({ handedness: v })}
        options={[
          { value: 'left', label: 'Left-handed' },
          { value: 'right', label: 'Right-handed' },
        ]}
      />
      <Field label="Stage" hint="Moves up by itself after 3 of 5 full rounds beat the target. Change it here only if it’s clearly wrong.">
        <select className={inputClass} value={profile.stageReached} onChange={(e) => save({ stageReached: Number(e.target.value) as StageId })}>
          {STAGES.map((s) => (
            <option key={s.id} value={s.id}>
              {s.id}. {s.name}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Biggest leak (used until you’ve logged a round)">
        <select className={inputClass} value={profile.selfReportedLeak} onChange={(e) => save({ selfReportedLeak: e.target.value as FocusArea })}>
          {(Object.keys(FOCUS_LABEL) as FocusArea[]).map((f) => (
            <option key={f} value={f}>
              {FOCUS_LABEL[f]}
            </option>
          ))}
        </select>
      </Field>
    </Card>
  );
}

function ApiKeyCard() {
  const [key, setKey] = useState('');
  const [has, setHas] = useState(false);
  const [msg, setMsg] = useState('');
  useEffect(() => {
    getSetting('anthropicApiKey').then((k) => setHas(!!k));
  }, []);
  return (
    <Card>
      <H2>AI swing coach</H2>
      <p>
        Swing reviews and Deep analysis use Claude. You need your own Anthropic API key: sign in to the Claude Console at
        platform.claude.com, add some credit, and create a key. A review costs about 5–10 US cents and a deep analysis about 50–70, so US$5
        pays for about 50 reviews or 8 deep analyses.
      </p>
      <ul className="mt-2 list-disc space-y-1 pl-5 text-sm marker:text-pencil">
        <li>
          Set a <strong>monthly spend limit</strong> on the Console’s Spend limits page. US$5 is enough to start.
        </li>
        <li>The key is stored only on this phone. It isn’t included in backups. Anyone using your unlocked phone could see it.</li>
        <li>Only still frames from your swing are sent, not the whole video.</li>
      </ul>
      {has ? (
        <div className="mt-3 flex items-center justify-between gap-2">
          <span className="flex items-center gap-1.5 font-display text-lg font-semibold uppercase tracking-wide text-course">
            <IconTick className="text-2xl" /> Key saved
          </span>
          <Button
            variant="danger"
            onClick={async () => {
              await db.settings.delete('anthropicApiKey');
              setHas(false);
              setMsg('Key removed.');
            }}
          >
            Remove key
          </Button>
        </div>
      ) : (
        <div className="mt-3 space-y-2">
          <Field label="API key">
            <input
              className={inputClass}
              type="password"
              autoComplete="off"
              autoCapitalize="off"
              autoCorrect="off"
              spellCheck={false}
              placeholder="sk-ant-…"
              value={key}
              onChange={(e) => setKey(e.target.value)}
            />
          </Field>
          <Button
            className="w-full"
            disabled={!key.trim().startsWith('sk-ant-')}
            onClick={async () => {
              await setSetting('anthropicApiKey', key.trim());
              setKey('');
              setHas(true);
              setMsg('Swing reviews are switched on.');
            }}
          >
            Save key
          </Button>
        </div>
      )}
      {msg && (
        <p role="status" className="mt-2 text-sm text-pencil">
          {msg}
        </p>
      )}
    </Card>
  );
}

function BackupCard() {
  const fileRef = useRef<HTMLInputElement>(null);
  const [msg, setMsg] = useState('');
  const persisted = useLiveQuery(async () => (navigator.storage?.persisted ? navigator.storage.persisted() : false), []);
  const clipCount = useLiveQuery(() => db.clips.count(), []);
  return (
    <Card>
      <H2>Backup</H2>
      <p>
        Everything lives on this phone. Export a backup now and then (save it to iCloud Drive or Google Drive). If you clear your browser
        data or change phones, you can restore it.
      </p>
      <p className="mt-1 flex items-center gap-1.5 text-sm text-pencil">
        {persisted ? (
          <>
            Storage protection: on <IconTick className="text-lg text-course" />
          </>
        ) : (
          'Storage protection: not granted yet. Adding the app to your home screen helps.'
        )}
      </p>
      <div className="mt-3 grid gap-2">
        <Button onClick={async () => downloadText(`circled-backup-${isoDate(new Date())}.json`, await exportBackup())}>
          Export backup (everything but videos)
        </Button>
        <Button
          variant="secondary"
          disabled={!clipCount}
          onClick={async () => {
            const clips = await db.clips.toArray();
            for (const c of clips) {
              downloadBlob(`swing-${c.createdAt.slice(0, 10)}-${c.id}.${c.mimeType.split('/')[1]?.split(';')[0] || 'mp4'}`, c.blob);
              await new Promise((r) => setTimeout(r, 400));
            }
          }}
        >
          Download all swing videos ({clipCount ?? 0})
        </Button>
        <Button variant="secondary" onClick={() => fileRef.current?.click()}>
          Restore from a backup…
        </Button>
        <input
          ref={fileRef}
          type="file"
          accept="application/json,.json"
          className="sr-only"
          onChange={async (e) => {
            const f = e.target.files?.[0];
            if (!f) return;
            if (!confirm('Restoring replaces your rounds, scores, courses, practice and plans with the ones in the backup. Swing videos and your API key stay. Continue?')) return;
            try {
              await importBackup(await f.text());
              setMsg('Backup restored.');
            } catch (err) {
              setMsg(`Couldn’t restore: ${(err as Error).message}`);
            }
            e.target.value = '';
          }}
        />
      </div>
      {msg && (
        <p role="status" className="mt-2 text-sm">
          {msg}
        </p>
      )}
      <Button
        variant="danger"
        className="mt-4 w-full"
        onClick={async () => {
          if (!confirm('Delete ALL data on this phone, including videos? This can’t be undone.')) return;
          await db.delete();
          location.reload();
        }}
      >
        Delete all data
      </Button>
    </Card>
  );
}

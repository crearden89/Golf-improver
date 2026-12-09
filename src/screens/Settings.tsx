import { useEffect, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, getSetting, setSetting } from '../db/db';
import { rebuildPlan } from '../db/actions';
import { downloadBlob, downloadText, exportBackup, importBackup } from '../db/backup';
import { weekStartOf } from '../domain/planner';
import { STAGES } from '../domain/stages';
import { FOCUS_LABEL } from '../domain/focus';
import type { FocusArea, Handedness, Profile, Slot, StageId } from '../domain/types';
import { Button, Card, Field, H2, Page, Segmented, inputClass } from '../components/ui';
import { SlotEditor } from '../components/SlotEditor';
import { isoDate } from '../domain/planner';

export default function Settings() {
  const profile = useLiveQuery(() => db.profile.get('me'));
  if (!profile) return null;
  return (
    <Page title="Settings">
      <WeekCard profile={profile} />
      <AboutCard profile={profile} />
      <ApiKeyCard />
      <BackupCard />
    </Page>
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
        {saved ? 'Saved. This week’s plan is updated ✓' : 'Save and update this week’s plan'}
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
        <input className={inputClass} defaultValue={profile.name} onBlur={(e) => db.profile.update('me', { name: e.target.value.trim() })} />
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
      <p className="text-sm text-stone-700">
        Swing reviews use Claude. You need your own Anthropic API key: sign in at console.anthropic.com, add some credit (US$5 lasts a long
        time, at about 5–10 US cents per review), and create a key.
      </p>
      <ul className="mt-2 list-disc pl-5 text-sm text-stone-700">
        <li>
          Set a <strong>monthly spend limit</strong> in the Console (Settings → Limits). US$5 is plenty.
        </li>
        <li>The key is stored only on this phone. It isn’t included in backups. Anyone using your unlocked phone could see it.</li>
        <li>Only still frames from your swing are sent, not the whole video.</li>
      </ul>
      {has ? (
        <div className="mt-3 flex items-center justify-between gap-2">
          <span className="font-semibold text-fairway-800">Key saved ✓</span>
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
              setMsg('Key saved.');
            }}
          >
            Save key
          </Button>
        </div>
      )}
      {msg && <p className="mt-2 text-sm text-stone-600">{msg}</p>}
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
      <p className="text-sm text-stone-700">
        Everything lives on this phone. Export a backup now and then (save it to iCloud Drive or Google Drive). If you clear your browser
        data or change phones, you can restore it.
      </p>
      <p className="mt-1 text-sm text-stone-500">
        Storage protection: {persisted ? 'on ✓' : 'not granted yet. Adding the app to your home screen helps.'}
      </p>
      <div className="mt-3 grid gap-2">
        <Button onClick={async () => downloadText(`golf-improver-backup-${isoDate(new Date())}.json`, await exportBackup())}>
          Export backup (rounds, practice, plans, reviews)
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
            if (!confirm('Restoring replaces your rounds, practice and plans with the backup. Continue?')) return;
            try {
              await importBackup(await f.text());
              setMsg('Backup restored ✓');
            } catch (err) {
              setMsg(`Couldn’t restore: ${(err as Error).message}`);
            }
            e.target.value = '';
          }}
        />
      </div>
      {msg && <p className="mt-2 text-sm text-stone-700">{msg}</p>}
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

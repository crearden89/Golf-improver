import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { db } from '../db/db';
import type { CameraAngle, Curve, StartDirection, Strike } from '../domain/types';
import { Button, Card, Field, H2, Page, Segmented, inputClass } from '../components/ui';
import { CLUBS, useObjectUrl } from '../components/media';

const MAX_MB = 150;

export default function SwingNew() {
  const navigate = useNavigate();
  const [file, setFile] = useState<File>();
  const [club, setClub] = useState('7-iron');
  const [angle, setAngle] = useState<CameraAngle>('faceOn');
  const [start, setStart] = useState<StartDirection>('unsure');
  const [curve, setCurve] = useState<Curve>('unsure');
  const [strike, setStrike] = useState<Strike>('unsure');
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const preview = useObjectUrl(file);
  const isVideo = file?.type.startsWith('video/') ?? false;

  function pick(f: File | undefined) {
    setError('');
    if (!f) return;
    if (!f.type.startsWith('video/') && !f.type.startsWith('image/')) return setError('Choose a video or a photo.');
    if (f.size > MAX_MB * 1024 * 1024) return setError(`That file is over ${MAX_MB} MB. Trim it to one swing in your phone’s Photos app first.`);
    setFile(f);
  }

  async function save() {
    if (!file) return;
    setSaving(true);
    try {
      const id = await db.clips.add({
        createdAt: new Date().toISOString(),
        kind: isVideo ? 'video' : 'photo',
        blob: file,
        mimeType: file.type,
        club,
        angle,
        startDirection: start,
        curve,
        strike,
        note: note.trim(),
      });
      navigate(`/swing/${id}`, { replace: true });
    } catch {
      setError('Could not save. Your phone may be low on storage.');
      setSaving(false);
    }
  }

  const dirs = [
    { value: 'left', label: '← Left' },
    { value: 'straight', label: 'Straight' },
    { value: 'right', label: 'Right →' },
    { value: 'unsure', label: 'Not sure' },
  ] as const;

  return (
    <Page title="Add a swing">
      <Card>
        <div className="grid grid-cols-2 gap-2">
          <label className="flex min-h-12 cursor-pointer items-center justify-center rounded-xl bg-fairway-800 px-3 text-center font-semibold text-white">
            Record video
            <input type="file" accept="video/*" capture="environment" className="sr-only" onChange={(e) => pick(e.target.files?.[0])} />
          </label>
          <label className="flex min-h-12 cursor-pointer items-center justify-center rounded-xl bg-fairway-100 px-3 text-center font-semibold text-fairway-900">
            Choose from phone
            <input type="file" accept="video/*,image/*" className="sr-only" onChange={(e) => pick(e.target.files?.[0])} />
          </label>
        </div>
        {error && (
          <p role="alert" className="mt-2 text-sm text-red-700">
            {error}
          </p>
        )}
        {preview &&
          (isVideo ? (
            <video src={preview} controls playsInline muted className="mt-3 max-h-96 w-full rounded-xl bg-black" />
          ) : (
            <img src={preview} alt="Selected swing" className="mt-3 max-h-96 w-full rounded-xl bg-black object-contain" />
          ))}
      </Card>

      <Card>
        <H2>About this swing</H2>
        <Field label="Club">
          <select className={inputClass} value={club} onChange={(e) => setClub(e.target.value)}>
            {CLUBS.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </Field>
        <Segmented
          label="Camera angle"
          value={angle}
          cols={2}
          onChange={setAngle}
          options={[
            { value: 'faceOn', label: 'Face-on' },
            { value: 'downTheLine', label: 'Down the line' },
          ]}
        />
        <Segmented label="Ball started (looking at the target)" value={start} cols={4} onChange={setStart} options={[...dirs]} />
        <Segmented label="Then it curved" value={curve} cols={4} onChange={setCurve} options={[...dirs]} />
        <Segmented
          label="Strike felt"
          value={strike}
          cols={4}
          onChange={setStrike}
          options={[
            { value: 'solid', label: 'Solid' },
            { value: 'fat', label: 'Fat' },
            { value: 'thin', label: 'Thin' },
            { value: 'top', label: 'Topped' },
            { value: 'toe', label: 'Toe' },
            { value: 'heel', label: 'Heel/shank' },
            { value: 'unsure', label: 'Not sure' },
          ]}
        />
        <Field label="Anything else? (optional)">
          <input className={inputClass} value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Usual miss with irons" />
        </Field>
        <p className="text-sm text-stone-600">Ball flight is the best clue to what’s going on, so tag it if you saw it.</p>
      </Card>
      <Button className="w-full" disabled={!file || saving} onClick={save}>
        {saving ? 'Saving…' : 'Save swing'}
      </Button>
    </Page>
  );
}

import { useState } from 'react';
import { db } from '../db/db';
import { rebuildPlan } from '../db/actions';
import { weekStartOf } from '../domain/planner';
import { stageForTypicalScore, getStage } from '../domain/stages';
import type { FocusArea, Handedness, Slot } from '../domain/types';
import { FOCUS_LABEL } from '../domain/focus';
import { Button, Card, Field, H2, Label, Segmented, inputClass } from '../components/ui';
import { SlotEditor } from '../components/SlotEditor';
import { APP_NAME } from '../brand';

const DEFAULT_SLOTS: Slot[] = [
  { day: 0, location: 'home', minutes: 10 },
  { day: 2, location: 'home', minutes: 10 },
  { day: 3, location: 'range', minutes: 30 },
  { day: 5, location: 'course', minutes: 240 },
];

export default function Onboarding() {
  const [step, setStep] = useState(0);
  const [name, setName] = useState('');
  const [handedness, setHandedness] = useState<Handedness>('left');
  const [typical, setTypical] = useState(105);
  const [leak, setLeak] = useState<FocusArea>('teeShot');
  const [slots, setSlots] = useState<Slot[]>(DEFAULT_SLOTS);
  const [saving, setSaving] = useState(false);
  const stage = getStage(stageForTypicalScore(typical));

  async function finish() {
    setSaving(true);
    await db.profile.put({
      id: 'me',
      name: name.trim(),
      handedness,
      typicalScore: typical,
      stageReached: stage.id,
      selfReportedLeak: leak,
      slots,
      createdAt: new Date().toISOString(),
    });
    await rebuildPlan(weekStartOf(new Date()));
  }

  return (
    <div className="safe-top mx-auto max-w-xl space-y-6 px-4 pb-10 pt-6">
      <Card tone="cover">
        <div className="py-5 text-center">
          <p className="caps text-[0.8rem] text-gold">Your yardage book</p>
          <h1 className="mt-1 font-display text-6xl font-bold uppercase leading-none tracking-tight">{APP_NAME}</h1>
          <p className="mx-auto mt-3 max-w-[18rem] text-course-light">Break 100, then 90, then 80, with a plan that fits your real week.</p>
        </div>
      </Card>

      <Label className="text-center">Step {step + 1} of 3</Label>

      {step === 0 && (
        <Card tone="box">
          <H2>About you</H2>
          <Field label="First name (optional)">
            <input
              className={inputClass}
              value={name}
              onChange={(e) => setName(e.target.value)}
              autoComplete="given-name"
              autoCapitalize="words"
              autoCorrect="off"
              spellCheck={false}
            />
          </Field>
          <Segmented
            label="Which way do you swing?"
            value={handedness}
            cols={2}
            onChange={setHandedness}
            options={[
              { value: 'left', label: 'Left-handed' },
              { value: 'right', label: 'Right-handed' },
            ]}
          />
          <Field label="What do you usually shoot for 18 holes?" hint={`That puts you at stage: ${stage.name}.`}>
            <input
              className={inputClass}
              type="number"
              inputMode="numeric"
              min={60}
              max={160}
              value={typical}
              onChange={(e) => setTypical(Number(e.target.value) || 0)}
            />
          </Field>
          <p className="mt-2 text-sm text-pencil">Everything you enter stays on this phone, in this browser. There’s no account and no cloud.</p>
          <Button className="mt-3 w-full" onClick={() => setStep(1)} disabled={typical < 60 || typical > 160}>
            Next
          </Button>
        </Card>
      )}

      {step === 1 && (
        <Card tone="box">
          <H2>What costs you the most shots?</H2>
          <p className="mb-2 text-sm text-pencil">Your best guess for now. After you log a few rounds, the app works this out from your numbers.</p>
          <Segmented
            value={leak}
            cols={2}
            onChange={setLeak}
            options={(['teeShot', 'shortGame', 'putting', 'bunker', 'approach', 'strategy'] as FocusArea[]).map((f) => ({
              value: f,
              label: FOCUS_LABEL[f],
            }))}
          />
          <div className="mt-3 grid grid-cols-2 gap-2">
            <Button variant="secondary" onClick={() => setStep(0)}>
              Back
            </Button>
            <Button onClick={() => setStep(2)}>Next</Button>
          </div>
        </Card>
      )}

      {step === 2 && (
        <Card tone="box">
          <H2>Your realistic week</H2>
          <p className="mb-3 text-sm text-pencil">
            Pick only what you can really do in a normal week. 10 minutes of putting on the carpet counts. You can change this any time, and
            there’s a “busy week” button for when life gets in the way.
          </p>
          <SlotEditor slots={slots} onChange={setSlots} />
          <div className="mt-4 grid grid-cols-2 gap-2">
            <Button variant="secondary" onClick={() => setStep(1)}>
              Back
            </Button>
            <Button onClick={finish} disabled={saving || slots.length === 0}>
              {saving ? 'Building your plan…' : 'Build my plan'}
            </Button>
          </div>
        </Card>
      )}
    </div>
  );
}

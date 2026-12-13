// End-to-end smoke test at iPhone size. Run: npm run build && npx vite preview --port 4173 & node e2e/smoke.mjs
// The AI calls are faked with page.route, so no API key or credit is used.
import fs from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const { chromium, devices } = require('playwright');
const here = path.dirname(fileURLToPath(import.meta.url));
const BASE = process.env.BASE_URL ?? 'http://localhost:4173';
const SHOTS = process.env.SHOTS_DIR;

const fail = (m) => {
  console.error('FAIL:', m);
  process.exitCode = 1;
};
const ok = (m) => console.log('ok  -', m);

// Deep analysis (spec 13.6) runs on the test clip: 3 s of colour bars, 480 × 640, with no person and
// no sound. So the pose source is stubbed with the golden swing's landmarks, played at double speed so
// the whole swing fits (clip frame i shows golden frame 270 + 2i: address, takeaway near frame 22,
// impact near 71) and scaled evenly into the frame. The club locator's reply is the golden clubhead.
const GOLDEN = path.join(here, '../docs/deep-analysis/golden');
const golden = JSON.parse(await fs.readFile(path.join(GOLDEN, 'cam-2026-12-13.landmarks.json'), 'utf8'));
const goldenClub = JSON.parse(await fs.readFile(path.join(GOLDEN, 'cam-2026-12-13.clubhead.json'), 'utf8'));
const FIRST = 270;
const STEP = 2;
const CLIP = { w: 480, h: 640, fps: 30 };
const fit = (w, h) => ({ k: h / golden.frameHeight, dx: (w - (golden.frameWidth * h) / golden.frameHeight) / 2 });

const browser = await chromium.launch();
const context = await browser.newContext({ ...devices['iPhone 14'] });
// Build prompt "Must not": no network calls beyond the Claude calls (faked below) and the app's own
// files. Requests to any other site are collected and fail the run at the end.
const appOrigin = new URL(BASE).origin;
const otherSites = new Set();
const watchSites = (ctx) =>
  ctx.on('request', (req) => {
    const url = new URL(req.url());
    if (!url.protocol.startsWith('http')) return; // data: and blob: addresses never leave the phone
    if (url.origin !== appOrigin && url.origin !== 'https://api.anthropic.com') otherSites.add(url.host);
  });
watchSites(context);
await context.addInitScript(
  ({ L, W, first, step, srcW, srcH }) => {
    const at = (t) => first + step * Math.round(t * 30);
    const scale = (w, h) => ({ k: h / srcH, dx: (w - (srcW * h) / srcH) / 2 });
    window.__circledPoseStub = {
      detect(t, w, h) {
        const f = at(t);
        if (!L.nose[f]) return null;
        const { k, dx } = scale(w, h);
        const points = {};
        for (const [j, s] of Object.entries(L)) if (s[f]) points[j] = [s[f][0] * k + dx, s[f][1] * k];
        const world = {};
        for (const [j, s] of Object.entries(W)) world[j] = s[f];
        return { points, world };
      },
      // The crown when standing upright: the golden session measured 968 px from crown to heel.
      silhouetteTopY(t, w, h) {
        const f = at(t);
        return (Math.max(L.left_ankle[f][1], L.right_ankle[f][1]) - 968) * scale(w, h).k;
      },
    };
  },
  { L: golden.landmarks, W: golden.world, first: FIRST, step: STEP, srcW: golden.frameWidth, srcH: golden.frameHeight },
);
const page = await context.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => m.type() === 'error' && errors.push(`console: ${m.text()}`));
const nav = (name) => page.getByRole('navigation').getByRole('link', { name, exact: true });
const shot = async (name) => SHOTS && page.screenshot({ path: path.join(SHOTS, `${name}.png`), fullPage: true });

// --- Fake Claude: the swing review, and Deep analysis's club locator and coach writer, told apart by the
// reply's JSON schema.
const reviewReply = {
  observations: ['Ball position looks centred', 'Weight stays on the trail foot at impact'],
  primaryFault: 'Weight hanging back on the trail side',
  whyItMatters: 'The club bottoms out behind the ball, so you hit it fat.',
  oneFix: 'Finish with 90% of your weight on your lead foot.',
  drill: { name: 'Towel drill', steps: ['Towel 10 cm behind the ball', 'Half swings'], measure: '7 of 10 miss the towel' },
  libraryDrillId: 'strike-towel',
  filmNextTime: 'Face-on, hip height.',
  confidence: 'medium',
};
// The golden clubhead at a golden frame: between two visible marks, or the nearest mark.
const GOLDEN_STATUS = { visible: 'visible', behindHead: 'hidden', estimatedOffFrame: 'offFrame' };
function goldenClubAt(frame) {
  const marks = goldenClub.points;
  const before = marks.findLast((m) => m.frame <= frame);
  const after = marks.find((m) => m.frame >= frame);
  const near = !before ? after : !after ? before : frame - before.frame <= after.frame - frame ? before : after;
  if (!before || !after || before.status !== 'visible' || after.status !== 'visible') {
    const status = GOLDEN_STATUS[near.status];
    return status === 'visible' ? { status, x: near.x, y: near.y } : { status, x: -1, y: -1 };
  }
  const k = after.frame === before.frame ? 0 : (frame - before.frame) / (after.frame - before.frame);
  return { status: 'visible', x: before.x + (after.x - before.x) * k, y: before.y + (after.y - before.y) * k };
}
function locatorReply(text) {
  const { k, dx } = fit(CLIP.w, CLIP.h);
  const sent = [...(text.split('\n')[0].split('):')[1] ?? '').matchAll(/(\d+): (\d+\.\d+)/g)];
  return {
    frames: sent.map(([, index, time]) => {
      const c = goldenClubAt(FIRST + STEP * Math.round(Number(time) * CLIP.fps));
      const xy = c.status === 'visible' ? { x: Math.round(c.x * k + dx), y: Math.round(c.y * k) } : { x: -1, y: -1 };
      return { index: Number(index), status: c.status, ...xy, confidence: 'high' };
    }),
  };
}
// Coaching that keeps spec 10's rules for whatever this clip's checks came to.
function coachReply(text) {
  const rows = [...text.matchAll(/^- (\w+) \|.*\| (PASSED|NOT YET)( \| low confidence)?$/gm)].map(([, key, result, low]) => ({ key, passed: result === 'PASSED', low: !!low }));
  const passed = rows.filter((r) => r.passed);
  return {
    strongPoints: passed.slice(0, 2).map((r) => ({ checkKey: r.key, title: 'Like the pros', text: 'This one matches the pros. Keep it.' })),
    mainFix: { checkKey: rows.find((r) => !r.passed && !r.low)?.key ?? 'tempo', title: 'Smooth, then quick', text: 'Keep the slow start, then swing down quickly.' },
    drills: [
      { name: 'Mirror top', how: 'Swing to the top in front of a mirror and hold it.', reps: '2 sets of 10 swings, no ball', libraryDrillId: 'swing-mirror-top' },
      { name: 'Count one-two', how: 'Say one on the way back, two on the way down.', reps: '3 sets of 10 balls', libraryDrillId: 'none' },
      { name: 'Whoosh', how: 'Make the loudest whoosh just past the ball.', reps: '3 sets of 10 swings', libraryDrillId: 'none' },
    ],
    howToCheck: 'Film again and beat your downswing time.',
    styleMatch: { player: 'none', why: '' },
  };
}
let aiRequest;
const deepCalls = [];
await page.route('https://api.anthropic.com/**', async (route) => {
  const body = JSON.parse(route.request().postData() ?? '{}');
  const schema = JSON.stringify(body.output_config?.format?.schema ?? {});
  const text = (body.messages?.[0]?.content ?? []).find((c) => c.type === 'text')?.text ?? '';
  let answer = reviewReply;
  if (schema.includes('"strongPoints"')) {
    answer = coachReply(text);
    deepCalls.push({ kind: 'coach', body });
  } else if (schema.includes('"frames"')) {
    answer = locatorReply(text);
    deepCalls.push({ kind: 'locator', body });
  } else aiRequest = body;
  await route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({
      id: 'msg_test',
      type: 'message',
      role: 'assistant',
      model: 'claude-opus-5-5',
      stop_reason: 'end_turn',
      stop_details: null,
      usage: { input_tokens: 6200, output_tokens: 1400 },
      content: [{ type: 'text', text: JSON.stringify(answer) }],
    }),
  });
});

await page.goto(BASE);

// --- The name, on the page, the opening screen and the home screen
await page.getByLabel('First name (optional)').waitFor();
const title = await page.title();
const opening = await page.getByRole('heading', { name: 'Circled', exact: true }).count();
const manifest = await (await page.request.get(`${BASE}/manifest.webmanifest`)).json();
if (title !== 'Circled' || !opening || manifest.name !== 'Circled' || manifest.short_name !== 'Circled')
  fail(`name: title ${title}, opening heading ${opening}, manifest ${manifest.name} / ${manifest.short_name}`);
else ok('named Circled: page title, opening screen and home-screen name');
const maskable = manifest.icons.find((i) => i.purpose === 'maskable');
const iconPaths = [...manifest.icons.map((i) => i.src), 'apple-touch-icon.png', 'favicon.svg'];
const missing = [];
for (const src of iconPaths) if (!(await page.request.get(`${BASE}/${src}`)).ok()) missing.push(src);
if (maskable?.src !== 'icon-maskable-512.png' || missing.length) fail(`icons: maskable ${maskable?.src}, missing ${missing.join(', ')}`);
else ok('home-screen icons load, with a separate maskable icon');

// --- Onboarding
await page.getByLabel('First name (optional)').fill('Sam');
await page.getByRole('button', { name: 'Left-handed' }).click();
await page.getByLabel('What do you usually shoot for 18 holes?').fill('104');
await shot('01-onboarding');
await page.getByRole('button', { name: 'Next' }).click();
await page.getByRole('button', { name: 'Tee shots' }).click();
await page.getByRole('button', { name: 'Next' }).click();
await shot('02-week');
await page.getByRole('button', { name: 'Build my plan' }).click();
await page.getByText('Break 100').first().waitFor();
await page.getByText('Your #1 shot leak').waitFor();
ok('onboarding builds a plan');
await shot('03-today');

const minutesText = await page.getByText(/min planned/).textContent();
const m = minutesText.match(/(\d+) of (\d+) min planned/);
if (!m || Number(m[1]) > Number(m[2])) fail(`plan over budget: ${minutesText}`);
else ok(`plan within time budget (${m[1]} of ${m[2]} min)`);

// --- Busy week toggle
await page.getByRole('button', { name: /Busy week/ }).click();
await page.getByText('30 of 30 min planned').waitFor();
ok('busy week = 30 min');
await page.getByRole('button', { name: 'Back to my normal week' }).click();

// --- Your bag: save a 7-iron carry
await page.getByRole('link', { name: 'Settings' }).click();
await page.getByRole('link', { name: /Your bag/ }).click();
await page.getByLabel('7-iron: carry in metres').fill('135');
await page.getByLabel('8-iron: carry in metres').fill('9');
await page.getByLabel('8-iron: carry in metres').blur();
await page.getByText('Whole metres, from 10 to 350.').waitFor();
await page.getByLabel('8-iron: carry in metres').fill('');
await page.getByRole('button', { name: 'Done' }).click();
await page.getByRole('heading', { name: 'Your book' }).waitFor();
// The heading shows before Settings has read the bag back, so wait for the line to catch up.
const bagSaved = await page
  .getByRole('link', { name: /Your bag.*1 carry/ })
  .waitFor({ timeout: 5000 })
  .then(() => true, () => false);
if (!bagSaved) fail('bag carry not saved');
else ok('bag refuses a 9 m carry and saves the 7-iron at 135 m');

// --- Log an 18-hole round where 3-putts are the big leak
await nav('Round').click();
await page.getByRole('button', { name: 'Start logging a round' }).click();
await page.getByLabel('Course name').fill('Test Links');
await page.getByRole('button', { name: 'Start' }).click();
// The bag on the hole page picks the club for 130 m to the flag.
await page.getByRole('button', { name: 'Bag' }).click();
await page.getByLabel('Metres to the flag').fill('130');
const pick = await page.getByRole('region', { name: 'Your bag' }).locator('mark').textContent();
if (pick !== '7-iron') fail(`bag picked ${pick} for 130 m`);
else ok('hole page bag picks the 7-iron for 130 m');
await page.getByRole('button', { name: 'Close the bag' }).click();
for (let i = 0; i < 18; i++) {
  if (i < 6) {
    await page.getByRole('button', { name: 'Putts: one more', exact: true }).click();
    await page.getByRole('button', { name: 'Strokes: one more', exact: true }).click();
  }
  if (i === 0) await shot('04-hole');
  // Hole i+1 is on screen: the forward button names the next hole (the back button names the one before).
  await page.getByRole('button', { name: i === 17 ? 'Finish' : `Hole ${i + 2}`, exact: true }).click();
}
await page.getByText('Check and save').waitFor();
const total = await page.getByTestId('round-total').textContent();
if (total.trim() !== '96') fail(`expected 96, got ${total}`);
else ok('round total 96');
await page.getByRole('button', { name: 'Save round' }).click();
await page.getByText('Where the shots went').waitFor();
await shot('05-round-summary');
ok('round saved and summary shown');

await nav('Today').click();
await page.getByText('Your #1 shot leak').waitFor();
const leak = await page.locator('section', { hasText: 'Your #1 shot leak' }).textContent();
if (!leak.includes('Putting')) fail(`expected Putting leak, got: ${leak}`);
else ok('#1 leak is Putting after logging 6 three-putts');

// --- A past score typed in can be changed, then deleted
await page.getByRole('link', { name: 'Settings' }).click();
await page.getByRole('link', { name: /^Handicap/ }).click();
await page.getByRole('link', { name: 'Add a past score' }).click();
await page.getByLabel(/^Score/).fill('101');
await page.getByRole('button', { name: 'Save score' }).click();
await page.getByText('Scores you typed in (1)', { exact: false }).click();
await page.getByRole('link', { name: /Test Links · 18 holes\s*101/ }).click();
await page.getByRole('heading', { name: 'Edit score' }).waitFor();
const typedScore = await page.getByLabel(/^Score/).inputValue();
if (typedScore !== '101') fail(`edit form opened with ${typedScore}, not 101`);
await page.getByLabel(/^Score/).fill('99');
await page.getByRole('button', { name: 'Save changes' }).click();
await page.getByText('Scores you typed in (1)', { exact: false }).click();
await page.getByRole('link', { name: /Test Links · 18 holes\s*99/ }).click();
page.once('dialog', (d) => d.accept());
await page.getByRole('button', { name: 'Delete this score' }).click();
await page.getByRole('link', { name: 'Add a past score' }).waitFor();
if (await page.getByText('Scores you typed in', { exact: false }).count()) fail('deleted past score still listed');
else ok('past score typed in, changed from 101 to 99, then deleted');

// --- Handicap: add Test Links' ratings and stroke index, then two past scores. With the round
// (96), that's 3 scores: differentials 23.5, 30.7 and 34.4 at Scratch 70.0 / Slope 125, so the
// handicap is the best one less 2.0 = 21.5.
await page.getByRole('link', { name: /Test Links.*Add ratings/ }).click();
await page.getByLabel(/^Tees/).fill('Blue');
await page.getByLabel(/^Scratch Rating/).fill('70.0');
await page.getByLabel(/^Slope Rating/).fill('125');
for (const h of [7, 3, 11, 15, 1, 9, 5, 13, 17, 8, 4, 12, 16, 2, 10, 6, 14, 18]) {
  await page.getByRole('button', { name: new RegExp(`^Hole ${h}: make it index`) }).click();
}
const index18 = await page.getByRole('button', { name: /^Hole 18: index/ }).getAttribute('aria-label');
await page.getByRole('button', { name: 'Save course' }).click();
await page.getByRole('link', { name: 'Add a past score' }).waitFor();
if (index18 !== 'Hole 18: index 18') fail(`stroke index taps: ${index18}`);
else ok('course ratings saved and 18 stroke-index taps set hole 18 as index 18');
for (const [date, score] of [
  ['2026-11-01', '104'],
  ['2026-11-15', '108'],
]) {
  await page.getByRole('link', { name: 'Add a past score' }).click();
  await page.getByLabel(/^Date/).fill(date);
  await page.getByLabel(/^Score/).fill(score);
  await page.getByRole('button', { name: 'Save score' }).click();
}
await page.getByText('Your best score of 3, less 2.0.').waitFor();
if (!(await page.getByText('21.5', { exact: true }).count())) fail('handicap is not 21.5');
else ok('two past scores and the round give a handicap of 21.5: best of 3, less 2.0');
// Daily Handicap at Test Links (par 72): (21.5 × 125 ÷ 113 − 2) × 0.93 × 0.9986 = 20.2, so 20; women 21.2, so 21.
const dailyCard = page.locator('section', { has: page.getByRole('heading', { name: 'Daily Handicap' }) });
await page.getByRole('button', { name: 'Men and boys' }).click();
await dailyCard.getByText('Play to it').waitFor();
const men = (await dailyCard.textContent()).match(/Daily Handicap(\d+)[\s\S]*Play to it(\d+)/);
await page.getByRole('button', { name: 'Women and girls' }).click();
await page.waitForTimeout(300);
const women = (await dailyCard.textContent()).match(/Daily Handicap(\d+)/);
if (men?.[1] !== '20' || men?.[2] !== '92' || women?.[1] !== '21') fail(`Daily Handicap: men ${men?.[1]} (play to ${men?.[2]}), women ${women?.[1]}`);
else ok('Daily Handicap 20 for men (play to 92) and 21 for women');
await page.getByRole('button', { name: 'Men and boys' }).click();
await nav('Today').click();
await page.getByText('Your #1 shot leak').waitFor();

// --- Practice session
await page.getByRole('link', { name: 'Start session' }).click();
await page.getByRole('button', { name: 'Your score: one more', exact: true }).click();
await shot('06-practice');
await page.getByRole('button', { name: /Done: save session/ }).click();
await page.getByText('Your #1 shot leak').waitFor();
ok('practice session logged');

// --- Settings: API key
await page.getByRole('link', { name: 'Settings' }).click();
await page.getByLabel('API key').fill('sk-ant-test-key');
await page.getByRole('button', { name: 'Save key' }).click();
await page.getByText('Key saved', { exact: true }).waitFor();
ok('API key saved');

// --- Swing upload + review (faked)
await nav('Swing').click();
await page.getByRole('link', { name: 'Add a swing video or photo' }).click();
await page.locator('input[type=file][accept="video/*,image/*"]').setInputFiles(path.join(here, 'test-swing.webm'));
await page.getByRole('button', { name: 'Down the line' }).click();
await page.getByRole('button', { name: 'Fat' }).click();
await page.getByRole('button', { name: 'Save swing' }).click();
await page.getByRole('button', { name: 'Ask the coach' }).waitFor();
await page.getByRole('button', { name: 'Forward one frame' }).click();
await page.getByRole('button', { name: '¼ speed' }).click();
await shot('07-clip');
await page.getByRole('button', { name: 'Ask the coach' }).click();
await page.getByText('Weight hanging back on the trail side').waitFor({ timeout: 20000 });
const imgs = (aiRequest?.messages?.[0]?.content ?? []).filter((c) => c.type === 'image');
if (imgs.length !== 8) fail(`expected 8 frames, got ${imgs.length}`);
else ok('8 frames sent to the AI coach');
if (!aiRequest.system.includes('left-handed')) fail('system prompt missing handedness');
else ok('prompt says left-handed');
await page.getByRole('button', { name: /Add “Towel behind the ball” to this week/ }).click();
await page.getByRole('button', { name: /Added/ }).waitFor();
await shot('08-review');
ok('review shown and drill added to week');

// --- Deep analysis on the same clip (spec 13.6), with the stubbed pose source and faked Claude
await page.getByRole('heading', { name: 'Deep analysis' }).waitFor();
// The video never leaves the phone (spec), but stills do: the card says so before anything is sent.
const saysWhatGoes = await page
  .getByText(/Claude gets about 30 still pictures.*never the video/)
  .waitFor({ timeout: 3000 })
  .then(() => true, () => false);
if (!saysWhatGoes) fail('the Deep analysis card doesn’t say what Claude gets before Run');
else ok('before Run, the card says Claude gets still pictures and never the video');
const runDeep = page.getByRole('button', { name: /Run deep analysis/ });
if (!(await runDeep.isDisabled())) fail('Deep analysis can start before a height is given');
await page.getByLabel('Your height in cm').fill('175');
await page.getByRole('button', { name: 'Save', exact: true }).click();
await page.getByText('Your height:').waitFor();
await page.getByRole('button', { name: 'No', exact: true }).click(); // not filmed in slow motion
await runDeep.click();
await page.getByRole('heading', { name: 'Working on your swing' }).waitFor();
const deepDone = (ms) =>
  Promise.race([
    page.getByText('checks passed').first().waitFor({ timeout: ms }).then(() => 'results'),
    page.getByRole('heading', { name: 'Tap your ball' }).waitFor({ timeout: ms }).then(() => 'ball'),
    page.getByRole('alert').first().waitFor({ timeout: ms }).then(() => 'error'),
  ]);
let deepOutcome = await deepDone(120_000);
if (deepOutcome === 'ball') {
  // Colour bars have no ball in them, so the app asks for one; impact then comes from the body.
  await page.getByRole('button', { name: 'Skip: no ball' }).click();
  deepOutcome = await deepDone(120_000);
}
if (deepOutcome !== 'results') fail(`Deep analysis ended with ${deepOutcome}: ${await page.getByRole('alert').first().textContent()}`);
else {
  const score = await page.getByText(/^\d of 9 checks passed$/).first().textContent();
  await page.getByRole('heading', { name: 'Your coaching' }).waitFor();
  await page.getByText('Smooth, then quick').waitFor();
  await page.getByText('Claude cost about', { exact: false }).waitFor();
  await page.waitForTimeout(1500); // the tracking stills draw from the video
  await shot('09-deep-results');
  ok(`Deep analysis results: table (${score}), timing chart and Claude's coaching`);

  const locator = deepCalls.filter((c) => c.kind === 'locator');
  const coach = deepCalls.filter((c) => c.kind === 'coach');
  const sentParts = deepCalls.flatMap((c) => c.body.messages.flatMap((m) => m.content));
  const stills = sentParts.filter((c) => c.type === 'image');
  const notStills = sentParts.filter((c) => c.type !== 'text' && !(c.type === 'image' && /^image\//.test(c.source?.media_type ?? '')));
  if (locator.length !== 1 || coach.length !== 1) fail(`Claude calls: ${locator.length} locator, ${coach.length} coach`);
  else if (!stills.length || notStills.length) fail(`sent to Claude: ${stills.length} stills and ${notStills.length} other parts`);
  else ok(`one locator call with ${stills.length} stills and one coach call; no video sent`);
  if (!coach[0]?.body.system.includes('left-handed')) fail('coach prompt missing handedness');
  else ok('coach prompt says left-handed');

  // --- The player report: exactly one A4 page (spec 12 and 13.6)
  await page.getByRole('link', { name: /Your player report/ }).click();
  await page.getByRole('heading', { name: 'Player report' }).waitFor();
  await page.waitForFunction(() => [...document.querySelectorAll('button')].some((b) => b.textContent === 'Save report as PDF' && !b.disabled), null, { timeout: 30_000 });
  const reportTitle = await page.title();
  if (!/^Sam - Golf player report - \d{1,2} [A-Z][a-z]+ \d{4}$/.test(reportTitle)) fail(`report page title: ${reportTitle}`);
  else ok(`the report's PDF is named “${reportTitle}”`);
  await shot('10-report');
  const pdf = await page.pdf({ preferCSSPageSize: true });
  if (SHOTS) await fs.writeFile(path.join(SHOTS, '11-report.pdf'), pdf);
  const raw = pdf.toString('latin1');
  const pages = (raw.match(/\/Type\s*\/Page(?!s)/g) ?? []).length;
  const box = raw.match(/\/MediaBox\s*\[\s*0\s+0\s+([\d.]+)\s+([\d.]+)\s*\]/);
  const a4 = box && Math.abs(Number(box[1]) - 595.3) < 2 && Math.abs(Number(box[2]) - 841.9) < 2;
  if (pages !== 1 || !a4) fail(`report PDF: ${pages} pages, ${box?.[1]} × ${box?.[2]} pt`);
  else ok('the player report prints to exactly one A4 page');
}

await nav('Today').click();
await page.getByText('Towel behind the ball').first().waitFor();
ok('review drill appears in this week');
if ((await page.title()) !== 'Circled') fail(`page title after the report: ${await page.title()}`);

// --- Progress
await nav('Progress').click();
await page.getByText('Score trend').waitFor();
await shot('09-progress');
const under100 = await page.locator('li', { hasText: 'First round under 100' }).textContent();
if (!/96/.test(under100) || !under100.includes('Test Links')) fail(`honour board: ${under100}`);
else ok('honour board shows the first round under 100: 96 at Test Links');
ok('progress screen renders');

// --- Backup export
await nav('Today').click();
await page.getByRole('link', { name: 'Settings' }).click();
const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: /Export backup/ }).click()]);
const backup = JSON.parse(await fs.readFile(await download.path(), 'utf8'));
if (!/^circled-backup-\d{4}-\d{2}-\d{2}\.json$/.test(download.suggestedFilename())) fail(`backup file named ${download.suggestedFilename()}`);
else ok('backup file is named circled-backup-<date>.json');
if (backup.rounds.length !== 1 || JSON.stringify(backup).includes('sk-ant-test-key')) fail('backup content wrong or contains the key');
else ok('backup exports the round and leaves out the API key');
const seven = backup.profile[0]?.bag?.find((c) => c.name === '7-iron');
if (backup.scores?.length !== 2 || seven?.carry !== 135 || backup.courses[0]?.slopeRating !== 125)
  fail(`backup: ${backup.scores?.length} past scores, 7-iron ${seven?.carry}, slope ${backup.courses[0]?.slopeRating}`);
else ok('backup includes the 2 past scores, the bag and the course ratings');
if (backup.analyses?.length !== 1 || backup.profile[0]?.heightCm !== 175) fail(`backup: ${backup.analyses?.length} deep analyses, height ${backup.profile[0]?.heightCm}`);
else ok('backup includes the deep analysis and the height');

// --- Data survives a reload
await page.reload();
await page.getByText('Your realistic week').waitFor();
await nav('Progress').click();
// The course now shows on the honour board and chart too, so look for the All rounds link.
await page.getByRole('link', { name: 'Test Links', exact: true }).waitFor();
ok('data survives reload');

// --- Horizontal overflow check on each main screen
for (const p of ['/', '/round', '/drills', '/swing', '/progress', '/settings', '/handicap', '/handicap/add', '/courses', '/courses/1', '/bag', '/swing/1/analysis', '/swing/1/analysis/report']) {
  await page.goto(`${BASE}/#${p}`);
  await page.waitForTimeout(300);
  const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  if (over > 1) fail(`horizontal overflow on ${p}: ${over}px`);
}
ok('no sideways scrolling on main screens');

// --- Coming back to the app on a Monday shows the new week (iOS often resumes without a reload)
const monday = await browser.newContext({ ...devices['iPhone 14'], timezoneId: 'Australia/Melbourne' });
watchSites(monday);
const mp = await monday.newPage();
mp.on('pageerror', (e) => errors.push(e.message));
await mp.clock.install({ time: new Date('2026-12-13T23:57:00+11:00') }); // a Sunday night in Melbourne
await mp.goto(BASE);
await mp.getByRole('button', { name: 'Left-handed' }).click();
await mp.getByRole('button', { name: 'Next' }).click();
await mp.getByRole('button', { name: 'Next' }).click();
await mp.getByRole('button', { name: 'Build my plan' }).click();
await mp.getByText(/^Wk 50\b/).waitFor();
await mp.clock.fastForward('05:00');
await mp.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
const rolled = await mp
  .getByText(/^Wk 51\b/)
  .waitFor({ timeout: 5000 })
  .then(() => true, () => false);
// The new week's plan is written just after the page moves on, so give it a moment.
const planWeeks = () =>
  mp.evaluate(async () => {
    const idb = await new Promise((res, rej) => {
      const r = indexedDB.open('golf-improver');
      r.onsuccess = () => res(r.result);
      r.onerror = rej;
    });
    const keys = await new Promise((res) => {
      const q = idb.transaction('plans').objectStore('plans').getAllKeys();
      q.onsuccess = () => res(q.result);
    });
    idb.close();
    return keys;
  });
let weeks = await planWeeks();
for (let i = 0; i < 25 && !weeks.includes('2026-12-14'); i++) {
  await mp.waitForTimeout(200);
  weeks = await planWeeks();
}
if (!rolled || !weeks.includes('2026-12-14')) fail(`after midnight: running head ${rolled ? 'Wk 51' : 'still Wk 50'}, plans ${weeks.join(', ')}`);
else ok('past midnight on Sunday, the app shows week 51 and plans the new week');
await monday.close();

if (otherSites.size) fail(`requests to other sites: ${[...otherSites].join(', ')}`);
else ok('no requests to any site but the app and Claude');
if (errors.length) fail(`page errors: ${errors.join(' | ')}`);
await browser.close();
console.log(process.exitCode ? 'SMOKE FAILED' : 'SMOKE PASSED');

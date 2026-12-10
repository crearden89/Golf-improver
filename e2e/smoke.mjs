// End-to-end smoke test at iPhone size. Run: npm run build && npx vite preview --port 4173 & node e2e/smoke.mjs
// The AI call is faked with page.route, so no API key or credit is used.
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

const browser = await chromium.launch();
const context = await browser.newContext({ ...devices['iPhone 14'] });
const page = await context.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
const nav = (name) => page.getByRole('navigation').getByRole('link', { name, exact: true });
const shot = async (name) => SHOTS && page.screenshot({ path: path.join(SHOTS, `${name}.png`), fullPage: true });

// Fake Claude reply
let aiRequest;
await page.route('https://api.anthropic.com/**', async (route) => {
  aiRequest = JSON.parse(route.request().postData() ?? '{}');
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
      content: [
        {
          type: 'text',
          text: JSON.stringify({
            observations: ['Ball position looks centred', 'Weight stays on the trail foot at impact'],
            primaryFault: 'Weight hanging back on the trail side',
            whyItMatters: 'The club bottoms out behind the ball, so you hit it fat.',
            oneFix: 'Finish with 90% of your weight on your lead foot.',
            drill: { name: 'Towel drill', steps: ['Towel 10 cm behind the ball', 'Half swings'], measure: '7 of 10 miss the towel' },
            libraryDrillId: 'strike-towel',
            filmNextTime: 'Face-on, hip height.',
            confidence: 'medium',
          }),
        },
      ],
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
if (!(await page.getByRole('link', { name: /Your bag.*1 carry/ }).count())) fail('bag carry not saved');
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

await nav('Today').click();
await page.getByText('Towel behind the ball').first().waitFor();
ok('review drill appears in this week');

// --- Progress
await nav('Progress').click();
await page.getByText('Score trend').waitFor();
await shot('09-progress');
ok('progress screen renders');

// --- Backup export
await nav('Today').click();
await page.getByRole('link', { name: 'Settings' }).click();
const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: /Export backup/ }).click()]);
const fs = await import('node:fs/promises');
const backup = JSON.parse(await fs.readFile(await download.path(), 'utf8'));
if (!/^circled-backup-\d{4}-\d{2}-\d{2}\.json$/.test(download.suggestedFilename())) fail(`backup file named ${download.suggestedFilename()}`);
else ok('backup file is named circled-backup-<date>.json');
if (backup.rounds.length !== 1 || JSON.stringify(backup).includes('sk-ant-test-key')) fail('backup content wrong or contains the key');
else ok('backup exports the round and leaves out the API key');

// --- Data survives a reload
await page.reload();
await page.getByText('Your realistic week').waitFor();
await nav('Progress').click();
// The course now shows on the honour board and chart too, so look for the All rounds link.
await page.getByRole('link', { name: 'Test Links', exact: true }).waitFor();
ok('data survives reload');

// --- Horizontal overflow check on each main screen
for (const p of ['/', '/round', '/drills', '/swing', '/progress', '/settings']) {
  await page.goto(`${BASE}/#${p}`);
  await page.waitForTimeout(300);
  const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  if (over > 1) fail(`horizontal overflow on ${p}: ${over}px`);
}
ok('no sideways scrolling on main screens');

if (errors.length) fail(`page errors: ${errors.join(' | ')}`);
await browser.close();
console.log(process.exitCode ? 'SMOKE FAILED' : 'SMOKE PASSED');

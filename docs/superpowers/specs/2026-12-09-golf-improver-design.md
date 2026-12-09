# Golf Improver: design and build plan

## Context
The golfer shoots over 100 and wants a phone app that steps them down: break 100, then 90, then 80, and so on. The plan has to be honest about how much time a busy week allows. They want to upload swing photos and videos and get useful feedback quickly. The repo `crearden89/Golf-improver` is empty (branch `claude/wonderful-allen-8edc0o` has no commits yet).

Decisions made:
- **Swing feedback:** the AI coach (Claude) reviews uploaded swings.
- **Storage:** on the phone only, with export and backup.
- **Programme:** the stage ladder **replaces** any fixed-length programme.
- **API key:** pasted into the app's Settings and stored on the phone. The app calls Claude directly, with no server.

Standing rules:
- Left-handed golfers are fully supported (and the default). All instruction uses lead and trail. For a left-hander a slice curves left and a hook curves right.
- Metric units, Australian English, dates day first.
- One fix at a time, each with one drill and one measure.

## Approaches considered
1. **Installable web app (PWA), key on the phone (chosen).** No App Store, no server, free hosting. Works offline at the course, except the AI review.
2. PWA plus a Vercel server function holding the key. The key is safer, but it needs a passcode, adds setup, and leaves more to maintain. Rejected.
3. Native iOS/Android app. Needs App Store accounts and a much bigger build, for no gain on these needs.

## Design

### 1. Stage ladder (`src/domain/stages.ts`)
Each stage has a score target, the 3–5 skills that matter most at that level (each with a benchmark), and a strategy rule.

| Stage | Target | What matters (benchmarks per 18 holes) |
|---|---|---|
| 1 Break 100 | <100 | Penalties ≤2; 3-putts ≤2; triple bogey or worse ≤3; on the green in one chip from 30 m ≥50%; out of bunkers first time. Strategy: "bogey is your par", play the straightest club off the tee (often hybrid or 5-wood), punch out sideways from trouble. |
| 2 Break 90 | <90 | Tee shot in play ≥70%; putts ≤34; doubles ≤4; up-and-down ≥25%; known carry distance (m) for every club, and wedge shots at 30/50/70 m. |
| 3 Break 80 | <80 | Greens in regulation ≥7; putts ≤32; up-and-down ≥40%; penalties ≤1; pre-shot routine; par-5 plan. |
| 4 Low single figures | <75 | Simple strokes-gained-style breakdown; refine the weakest area. |

**Promotion gate (my call):** 3 of your last 5 full 18-hole rounds under the target. 9-hole rounds count for stats but not for the gate. The app never demotes; it just shows the trend.

### 2. Shot-leak engine (`src/domain/focus.ts`)
After each round, each category is compared with the current stage's benchmarks. The engine estimates shots lost: each penalty is 1 shot; each 3-putt is 1; each extra chip before reaching the green is 1; strokes on triples and worse go beyond the double bogey. It ranks the categories and puts the **#1 leak** on the Home screen ("3-putts: 4.2 per round, target 2. This week: lag putting"). It sets a 2nd focus only when time allows. Pure functions, unit-tested.

### 3. Realistic weekly planner (`src/domain/planner.ts`)
- **Onboarding asks about real capacity:**
  - which days are possible
  - minutes per slot
  - home practice (putting on carpet, mirror work)
  - range trips per week
  - rounds per month
  - access to a short-game area
- **Building the week:** it runs Monday to Sunday and fills that capacity with sessions for the #1 leak. It **never exceeds the stated minutes**.
- **Session format** (from the golf-coach skill): warm-up, one focus with a drill, a measure (for example, "lag putts finishing inside 1 m, out of 10") and a log line.
- **"Busy week" button:** drops to a minimum dose of three 10-minute home sessions.
- **Missed sessions don't pile up.** Each week starts fresh.
- **Tracking:** shows "commitment kept %" and lets the plan be adjusted down without guilt.

### 4. Drill library (`src/domain/drills.ts`)
About 35 drills stored as data. Each is tagged with:
- stage and focus area
- location: home, range, short-game area or course
- minutes and equipment
- steps, the measure, and what "working" looks like

Wording uses lead and trail. Any left/right direction goes through `src/domain/handedness.ts`, so it is always correct for a left-hander.

### 5. Round logging (fast, on-course)
- **Saved courses:** a course is saved once with the pars for all 18 holes.
- **Per hole, big buttons, about 10 seconds:**
  - strokes and putts
  - tee shot: fairway, missed lead side, missed trail side, penalty, or not applicable on a par 3
  - penalties
  - chips before reaching the green (0, 1 or 2+)
  - bunker and whether it got out first time
- **After the round:** a summary of score and leaks against the stage targets, then the plan updates.

### 6. Swing photos and videos plus the AI coach (`src/ai/`)
- **Upload and playback:** record or upload video (or photos) on the phone. Playback includes slow motion (0.25×), frame-by-frame stepping, and a side-by-side comparison with an earlier clip.
- **Before a review, the golfer tags:**
  - the camera angle (face-on or down-the-line)
  - the club
  - the ball flight: start direction and curve
  - the strike
- **Frames sent:** The golfer marks address, top, impact and finish, or accepts 8 evenly spaced frames. `frames.ts` extracts them in the browser with a canvas, as JPEGs at about 768 px.
- **The request:** `swingReview.ts` uses `@anthropic-ai/sdk` in browser mode with the saved key.
  - model `claude-opus-5-5`, adaptive thinking, effort `medium`
  - server-side refusal fallback (`fallbacks: "default"`)
  - structured output: observations, primary fault, why it matters, **one** fix, one drill, what to film next time, and confidence
- **The prompt:** states that the golfer is left-handed, their current stage and #1 leak, and the rule that the diagnosis starts from ball flight (start direction comes from the face; curve comes from face-to-path).
- **Saving:** the review is saved with the clip, and the drill can be added to the week's plan with one tap.
- **Cost:** about 5–10 cents AUD per review, shown before sending. Settings advises a monthly spend limit in the Anthropic Console.

### 7. Storage, backup, PWA
- IndexedDB via Dexie (`src/db/db.ts`) holds the profile, courses, rounds, holes, practice logs, plans, media blobs and reviews.
- The app calls `navigator.storage.persist()` so the phone is less likely to clear the data.
- **Backup:** export and import the data as JSON; videos download separately.
- The app installs to the home screen and works offline, except the AI review.

### Screens
1. **Today:** this week's plan, the next session, the #1 leak and a stage progress bar.
2. **Log round**
3. **Practice:** a session timer with the drill steps, then enter the measure.
4. **Swing:** the clip library and new reviews.
5. **Progress:** the stage ladder, score trend, and stats against targets.
6. **Settings:** availability, handedness, API key, backup.

### Tech (my calls)
- Vite, React and TypeScript, with Tailwind
- React Router
- Dexie
- vite-plugin-pwa
- Vitest for the logic, Playwright for checks on a phone-sized screen
- Hosting: Vercel's free tier from the GitHub repo. **Deploying needs the owner's go-ahead first.** It publishes the app's code; personal data stays on the phone.

## Build order
1. Write the design doc to `docs/superpowers/specs/2026-12-09-golf-improver-design.md`, then the implementation plan (writing-plans skill). Commit to `claude/wonderful-allen-8edc0o`.
2. Scaffold: Vite, PWA, Dexie, routing, the base layout.
3. Domain logic with tests first: `handedness`, `stages`, `focus`, `planner`, `drills`.
4. Onboarding (capacity), then the Today screen and planner UI, then practice session logging.
5. Course and round logging, the round summary, and the Progress screen.
6. Swing library: upload, slow-mo, frame stepping, side-by-side, frame extraction.
7. AI review: Settings key entry, `swingReview.ts`, the review screen, and adding its drill to the plan.
8. Backup and restore, then the PWA manifest and offline support.
9. Mobile QA (app-mobile-qa skill), then commit and push. Deploy only after the owner confirms.

## Verification
- **Unit tests (`npm test`):**
  - the promotion gate (3 of last 5)
  - the leak ranking on sample rounds
  - the planner never exceeding the stated minutes, plus busy-week mode
  - left-hander direction text
  - frame-selection maths
- **Playwright at an iPhone screen size:** onboarding, then logging an 18-hole round, then checking that Today shows the expected #1 leak and a plan inside the time budget.
- **Swing check:** upload a short test video made with ffmpeg; frames extract, and slow-mo and side-by-side work. The AI call is stubbed in tests.
- **One real AI review:** only with the owner's own key, once it has been pasted in.
- **Install check:** the app installs to the home screen, and it reopens offline with its data intact.

## Calls I made (owner to check)
- the promotion gate: 3 of last 5 18-hole rounds
- the stage benchmarks above
- how the leak engine weights each mistake
- Opus 5.5 as the review model (Sonnet 5.5 would roughly halve the cost)
- Vercel for hosting
- the about-35-drill starting library

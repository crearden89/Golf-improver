# Deep analysis: design and build plan

## Context
Circled's AI coach review sends 8 still frames to Claude and gets back one fault, one fix and one drill. Cam wants a deeper option on a swing clip: **Deep analysis**. It tracks the body on every frame, measures the swing, compares it with pros, plays the clip back with lines drawn on it, and produces a one-page player report.

The full pipeline was proven by hand in one Claude session on 13/12/2026 (`docs/deep-analysis/session-prompts.md`). This spec turns that session into an app feature. The session's Python is in `docs/deep-analysis/reference-python/` for reference only; nothing in it ships.

Decisions made (Cam, 13/12/2026):
- **Runs on the phone.** Pose tracking and every measurement run in the browser. There is still no server. The video never leaves the phone.
- **Claude marks the clubhead.** About 30 gridded still frames go to Claude, which places the clubhead on each (the session did this by eye, because automatic detection failed about half the time). This uses the API key already in Settings.
- **Live overlay player.** The clip plays in the app with the drawing on top. There is no MP4 export in this version.

Standing rules (unchanged from the app spec):
- Left-handed golfers are the default and fully supported. Use lead and trail; all left/right goes through `src/domain/handedness.ts`.
- Metric units (cm, degrees, seconds), Australian English, dates day first.
- One fix at a time, each with drills and a measure.
- Everything is stored on the phone (Dexie). Nothing is sent anywhere except the frames and numbers sent to Claude.

## Scope of version 1
- **In:** down-the-line video clips (camera behind the golfer), real time (not slow motion), one swing per clip. The pipeline must still find each swing in a clip with several; see 6.9.
- **Out:** face-on clips (button disabled with a reason), photos, slow-motion clips (detected and refused; see 5.5), MP4 export, basketball.

## User flow
1. On `SwingClipView`, a new **Deep analysis** card sits under the AI coach review card. Its button is enabled when the clip is a video, the angle is down-the-line, the golfer has answered No to "Filmed in slow motion?", and the profile has a height. If height is missing, the card asks for it inline (cm, whole numbers, 120–220) and saves it to the profile.
2. Tapping **Run deep analysis** opens `/swing/:id/analysis`, which shows progress steps with plain names. These mirror the session's prompts:
   1. Finding the swing
   2. Tracking your body
   3. Measuring
   4. Marking the club (Claude)
   5. Comparing with pros
   6. Writing your report (Claude)

   Steps 1–3 and 5 work offline. If the phone is offline or has no API key, the analysis saves without the club path and coaching, and the page offers **Finish when online** for steps 4 and 6.
3. The results page (same route, once done) shows, top to bottom:
   1. Score (`3/9 checks passed`).
   2. **Tracking check**: three stills (address, top, impact) with lines drawn, plus a line: "Lines in the wrong place? Film again with your whole body in the frame."
   3. **Coach player** (section 11).
   4. The table against the pros.
   5. The timing chart.
   6. Two strong points, the one fix and three drills, each drill with an **Add to this week** button when it maps to a library drill.
   7. Style match.
   8. **Save report as PDF**.
4. A clip keeps its latest analysis. Running again replaces it after a confirm.

## Pipeline (all on the phone unless marked Claude)

All pixel constants below assume a **1920 px tall frame**; multiply them by `frameHeight / 1920`. Distances shown to the golfer are in cm. "Hands" = midpoint of the two wrist landmarks; "head" = midpoint of the two ear landmarks.

### 1. Read the video
- Decode with a `<video>` element (the browser applies the phone's rotation), as `src/ai/frames.ts` does now.
- **Frame rate:** play 1 s with `requestVideoFrameCallback` and take the median `mediaTime` step; fall back to 30 fps. Frame `i` is at `i / fps`.
- **Frame capture:** seek to the middle of each frame, `(i + 0.5) / fps`, so rounding never lands on the neighbouring frame. Draw to one reused canvas at full resolution, capped at 1920 px on the long side. If `requestVideoFrameCallback` is missing, seek only.
- **Memory:** process one frame at a time: capture, run pose, keep the landmarks, plus the few ball and horizon pixels the later steps need, then move on. Never hold more than one full-size frame. iPhone Safari will reload the page if a few hundred 1080 × 1920 canvases pile up. The ~30 club-locator frames and the 3 report stills are captured again when they're needed.

### 2. Find the swing (coarse pass, every third frame)
Pose-track every third frame of the whole clip (the session's first instruction). Hands are "up" when their y is above the shoulder midpoint's y + 50 px. Each block of up frames is one swing. Its window runs from 2.5 s before the first up frame to 2.0 s after the last, clipped to the clip.

### 3. Track the body (fine pass, every frame in each swing window)
- `@mediapipe/tasks-vision` `PoseLandmarker`, model `pose_landmarker_full.task`, `runningMode: 'IMAGE'`, `numPoses: 1`, GPU delegate with a CPU fallback.
- Bundle everything under `public/mediapipe/` so Deep analysis works offline:
  - copy the WASM files from `node_modules/@mediapipe/tasks-vision/wasm` with a `postinstall` script;
  - the model is not in the npm package, so add `scripts/fetch-pose-model.mjs` to download `https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/latest/pose_landmarker_full.task` once, and commit the file (about 9 MB);
  - precache both: add `task` and `wasm` to the Workbox `globPatterns`, and raise `maximumFileSizeToCacheInBytes` to 16 MB.
- Keep for each frame: 2D landmarks for nose, ears, shoulders, elbows, wrists, hips, knees, ankles, heels and foot index; and world landmarks for hips and shoulders. Frames with no pose are stored as null and skipped by every later step.
- Smooth every 2D landmark with a **centred 3-frame mean**, with the ends padded by repeating.
- The session's tracking is in `golden/cam-2026-12-13.landmarks.json` (legacy MediaPipe Pose, same 33 points). Expect small differences from the Tasks model; section 13 covers the tolerance.

### 4. Correct for the camera
- **Tilt (roll):** in each fine-pass frame, find where the bright grass starts below the trees. Grass = hue 60–110°, saturation > 0.35, value > 0.5, searched from 20% to 47% of the frame height. Take one column every 10 px, skipping the golfer's box plus a 40 px margin. Fit a line, drop points more than 10 px away, and refit; the slope's angle is the roll. Smooth over 9 frames. If fewer than 12 columns are found, use the clip's median roll; if there is none, use 0 and mark `levelConfidence: 'low'`. (Cam's clip: about 1.9–2.0°.)
- **Shake (shift):** use the ball while it sits on the mat (section 7) as a fixed point: shift = ball position − ball position at address. Outside the ball's window, or if the ball isn't found, block-match a 270 × 300 px patch of mat below and to the camera side of the ball against the address frame, searching ±40 px. (Cam's clip drifted about 25 px, the same as the ball's 22 px.)
- **Level:** for every point, subtract the shift, then rotate by −roll about the frame centre. All angles and distances below use levelled points.

### 5. Scale and timing
1. **Height in pixels at address**, using two methods:
   - **(a) Upright frame.** Find a frame after the finish where the golfer stands still and straight: knees within 15° of straight, still for 0.5 s. Height = top of the segmentation mask to the lowest heel or toe point. Run the `PoseLandmarker` with `outputSegmentationMasks: true` on that frame only. Carry it back to the address depth with depth ratio = `(feetY_address − horizonY_address) / (feetY_upright − horizonY_upright)`, where feetY is the lowest heel or toe point and horizonY is the grass-line height at the feet's x.
   - **(b) Legs.** Thigh and shin lengths at address, divided by 0.191 and 0.200 (MediaPipe landmark proportions measured on Cam standing upright).

   Use (a) when available. If (a) and (b) differ by more than 8%, use their mean and mark `scaleConfidence: 'low'`.
2. **px per cm** = height px ÷ `profile.heightCm`. (Cam: 1132 px ÷ 182.9 cm = 6.19.)
3. **Address window:** walk back from the first up frame while the 9-frame mean hand speed is above 0.5 cm per frame. Address is the 15 frames (0.5 s) before that point. Pose jitter alone is about 0.3–0.7 cm per frame, so don't use single-frame speed.
4. **Takeaway:** the first frame after address where the hands are more than 5 cm from their address position. Walk back while the distance is still above 1.3 cm and falling.
5. **Impact:** the midpoint between the last frame with the ball on the mat and the first frame it is gone, where "gone" means it never comes back. Cross-check with the audio: decode the clip's audio with `AudioContext.decodeAudioData`, take RMS in 10 ms windows, and find the peak within ±0.3 s.
   - If the peak is more than 0.1 s away, keep the ball time and mark `impactConfidence: 'low'`.
   - **Slow motion:** browsers can't read the iPhone's slow-motion flag, so the Deep analysis card asks "Filmed in slow motion?" (default No; Yes disables the button with "Deep analysis needs normal speed"). As a safety net, if takeaway to impact takes more than 5 s, stop with: "This looks like a slow-motion clip. Deep analysis needs normal speed. Film at normal speed and try again." (Cam's slow, real-time swing took 3.2 s; a 120 fps slow-motion clip stretches a normal swing to about 4–5 s, and 240 fps to about 8–10 s.)

   (Cam: ball gone between 13.733 and 13.767 s; audio peak 13.765 s.)
6. **Top:** hands highest (smallest levelled y) between takeaway and impact.
7. **Downswing start:** the first frame after the top where the hands are 2.5 cm below their top height. Walk back while still above 0.6 cm below and rising.
8. **Finish:** hands highest within 2 s after impact.
9. **Timings:** backswing = top − takeaway; pause = downswing start − top; downswing = impact − downswing start; tempo = backswing ÷ downswing.

### 6. Measurements
| Measure | How |
|---|---|
| Spine angle | Angle from vertical of the line from hip midpoint to shoulder midpoint (levelled). Address = mean over the address window; also at the top and at impact (the last frame with the ball on the mat). |
| Knee bend | 180° − the hip–knee–ankle angle. The lead side is the right side for a left-hander (`sides()`). Measured at address (mean), top and impact. |
| Trail knee straightens | Trail knee bend at address − at the top. |
| Head movement | Distance of the head (ear midpoint) from its address position, in cm. Report the maximum from takeaway to impact, and the value at impact. |
| Hip turn | From world landmarks: yaw = `atan2(z, x)` of right hip − left hip, unwrapped, with a centred 5-frame mean, relative to the address mean. The backswing direction sets the sign. Report the maximum turn from takeaway to the top, and how far open the hips are at impact. **Always shown as low confidence.** |
| Spine lost | Spine at address − at impact. |

**6.9 More than one swing:** each swing gets its own row. Best = most checks passed, ties broken by the tempo closest to 3.0. Worst = the reverse. Under the table, write one line in code, from the check that differs most between them in pass/fail and size: "What's different: your best swing came down in 0.6 s, your worst in 1.1 s." The coach writer is called once, for the best swing. With one swing, show no best or worst.

### 7. Ball, checks and score
- **Ball on the mat:** search the lower half of the address frame, outside the golfer's box, for a round blob. Accept either colour:
  - yellow: hue 36–66°, saturation ≥ 0.59, value ≥ 0.27;
  - white: saturation ≤ 0.2, value ≥ 0.85.

  The blob must be 15–1500 px in area, with a width-to-height ratio of 0.4–2.5. After that, search ±60 px around the last position in each frame. If no ball is found at address, ask the golfer to tap it on the address frame.
- **Ball flight (optional drawing only):** in the 6 frames after impact, look for a ball-coloured blob in a 30°-wide cone above the ball. Draw a line when 2 or more are found. (Cam: 5 positions, from 13.80 to 13.93 s.)
- **Checks:** the pass rules and benchmark values are in `docs/deep-analysis/benchmarks.json`. Copy them into `src/domain/deepBenchmarks.ts` with their sources and the retrieved date.

| Key | Pass when |
|---|---|
| setupBend | 30° ≤ spine at address ≤ 45° |
| headSteady | head max ≤ 5 cm |
| trailKneeLoads | trail knee straightens ≥ 5° |
| backswingTime | ≤ 1.2 s |
| downswingTime | ≤ 0.5 s |
| tempo | 2.5 ≤ tempo ≤ 3.5 |
| postureHeld | spine lost ≤ 5° |
| hipTurnBack | ≥ 35° (low confidence) |
| hipsOpenAtImpact | ≥ 25° (low confidence) |

- **Score** = checks passed, out of 9. Show it as `3/9`.

### 8. Club path (Claude)
1. **Pick about 30 frames:**
   - every 0.2 s from takeaway − 0.3 s to the top;
   - every 0.1 s from the top to the downswing start + 0.1 s;
   - every frame from the moment 60% of the way through the downswing to impact + 0.2 s;
   - every 0.2 s to the finish + 0.3 s.

   If there are more than 34, thin the slow parts first.
2. **Prepare each frame:** crop to the golfer's box from the address and top frames, plus 35% on every side (the club reaches well above and beside the golfer). Scale so the long side is 768 px. Draw a yellow grid every 100 original-frame px, with red labels in original-frame coordinates (so crops don't matter), and print "Frame n · t s" at the bottom. See `examples/` and the session's gridded sheets.
3. **Call Claude:** one request with all frames, `clubLocatorSystemPrompt()` and `clubLocatorUserPrompt()` from `src/ai/deepAnalysis/prompts.ts`, and `CLUB_LOCATOR_SCHEMA`. Use the same SDK options and error mapping as `runSwingReview`, with `REVIEW_MODEL`.
4. **Clean the answer:**
   - Drop any point that jumps more than 3 × the hands' movement + 40 px from both neighbours.
   - Treat hidden and offFrame frames as gaps.
   - Join the rest with monotone cubic interpolation (PCHIP) over time for each frame in the window.
   - Never draw across a gap longer than 0.35 s; start a new curve segment instead.
5. **Accuracy target:** on Cam's clip, mean error under 40 px against `golden/cam-2026-12-13.clubhead.json` on visible frames.

### 9. Benchmarks (no web search at run time)
`docs/deep-analysis/benchmarks.json` holds the average-player and pro values with source URLs (TPI, GOLFTEC, Tour Tempo, Grober/Yale, Garmin, a lab study on head movement), retrieved 13/12/2026. Show the sources in a "Where these numbers come from" disclosure on the results page.

### 10. Coaching text (Claude)
One call with `coachSystemPrompt()`, `coachUserPrompt()` and `COACH_SCHEMA`. The input is the nine checks (formatted values, benchmark text, passed, confidence), the timings, the club, the ball flight, the strike and the note. The output is:
- 2 strong points (from passed checks);
- 1 main fix;
- 3 drills with exact reps and a library drill id or `none`;
- a how-to-check line;
- a style match (a tour player, or `none`).

Before saving, validate in code:
- every strong point's `checkKey` passed;
- the main fix's `checkKey` failed and isn't a low-confidence check;
- there are exactly 2 strong points and 3 drills.

On failure, retry once, then show the numbers without the coaching text.

### 11. Coach player
- The `<video>` plays with a `<canvas>` of the same size absolutely positioned on top. Each video frame (`requestVideoFrameCallback`, or `requestAnimationFrame` plus `currentTime` as a fallback) draws the analysed frame nearest to `mediaTime`.
- **Drawing:**
  - lines along both arms, both legs and the back (hip midpoint → shoulder midpoint → head), with a thin shoulder line and hip line;
  - a dot on each of the 12 joints and the head;
  - lead side in orange `#FF8C1A`, trail side in cyan `#22D3EE`, back in white, each with a dark outline so it shows on sky and grass;
  - clubhead path from takeaway to now as a bright lime curve (`#DCFF00`) with a soft glow, and a dot on the current clubhead;
  - a red ring on the ball until impact, a white burst ring at impact, then the red launch line.

  The path fades out over 0.6 s about 2 s after the finish. Colour by lead and trail (via `sides()`), not by left and right, so the colours mean the same thing for every golfer.
- **Dark panel under the video** (`bg-ink`, paper text):
  - "GOLF", the clip time, and a phase pill: Address, Backswing, Top, Downswing, Impact, Follow-through, Finish, Done.
  - **Live** numbers: spine angle, lead knee, trail knee, head movement (cm), hip turn (with a "rough" tag), a backswing timer that counts up and freezes at the top, a downswing timer, and tempo (shown after impact).
  - **Checks:** each starts grey and turns into a drawn tick (green) or cross (red) when it can be judged:
    - set-up at takeaway;
    - backswing time, trail knee and hip turn at the top;
    - the rest at impact.

    Use shape as well as colour, like `BenchmarkTable`.
- **Result flash:** for 1 s from the finish, a card over the video shows "Swing 1", "3 of 9 checks", tempo against 3 to 1, and the impact time.
- **Controls:** reuse `VideoControls` (speed, frame step). Make the panel scrollable on small phones.

### 12. Player report (PDF)
- Route `/swing/:id/analysis/report`: a single A4 page with print CSS (`@page { size: A4; margin: 0 }`, `print-color-adjust: exact`).
- **Look:** dark background (`#141c17`), white text, one accent colour (`--color-highlight` `#f6e27a`). The session used lime; either is fine, but keep only one.
- **Content:**
  - **Top:** player name (`profile.name`), "Golf", the date (day first), and the score in big type.
  - **Middle:**
    - the table against the pros, with "Good" or "Work on" in words plus a mark;
    - an inline SVG timing chart: two stacked bars (You, Pro), with the backswing in grey and the downswing in the accent;
    - three stills with white lines and the accent club path. Render these from the coach-player drawing code onto a canvas at the three key frames, cropped to show the ball and feet.
  - **Bottom:** 2 strong points, the one fix, 3 drills with reps, and the how-to-check line.
  - **Footer:** a one-line method note plus the sources.
- **Words** for a 12-year-old (the coach writer already does this; labels in the table are fixed in `deepBenchmarks.ts`).
- **Save report as PDF** calls `window.print()`. On iPhone this opens the share sheet, where Save to Files gives a PDF.
- The whole page must fit on one A4 page. Test this in the e2e run with Playwright's `page.pdf()`.

## Data model
- `Profile.heightCm?: number`.
- New Dexie **version 3** table: `analyses: '++id, clipId, createdAt'`. Keep the database name `golf-improver` and all version 1–2 stores as they are. Add a test, like the round-1 upgrade test, that existing data survives.
- `DeepAnalysis`:
  - `clipId`, `createdAt`, `pipelineVersion`;
  - `inputs`: `heightCm`, `handedness`, `fps`, `frameSize`;
  - `swings[]`, each with:
    - `window`, `keyFrames`, `times`;
    - `metrics`, `checks`, `score`;
    - `frames` (smoothed 2D landmarks in video pixels, not levelled, rounded to 0.1 px, for drawing);
    - `ball`, `ballFlight`, `clubPath`;
    - `confidence` flags: `level`, `scale`, `impact`;
  - `coaching` (Claude result, or null);
  - `club` (status, model, tokens);
  - `costCents`.
- Include `analyses` in the backup export and import, and extend `backup` tests.

## Cost and time
- **Claude:** the locator sends about 30 images at 768 px (about 25–35k input tokens); the coach writer is about 2k tokens. That's about **15–25 US cents** per analysis at `REVIEW_MODEL` prices. Show "About 20 US cents" on the button, and record the actual cost with `costCents()`.
- **Phone time:** the coarse pass plus about 200 fine frames. Expect 30–90 s on a recent iPhone. Show step progress and a frame counter, keep the screen awake with the Wake Lock API where available, and allow **Cancel**.

## Errors and edge cases
Plain-words messages, shown in a `role="alert"` paragraph like the review card:

| Situation | Message or behaviour |
|---|---|
| No pose in more than 20% of swing frames | "We couldn't see your whole body. Film with your head to your feet in the frame." |
| No swing found | "We couldn't find a swing in this clip." |
| Ball never found and the golfer skips the tap | Impact comes from the audio peak alone, impact confidence is low, and the ball checks still run. |
| Face-on clip | Button disabled: "Deep analysis needs a down-the-line clip (camera behind you)." |
| Slow motion | See 5.5. |
| Claude errors | Reuse `ReviewError` mapping. Steps 4 and 6 can be retried without re-tracking. |

## 13. Testing (Vitest, same style as `src/ai/swingReview.test.ts`)
1. **Golden metrics:** `src/domain/deepMetrics.ts` must reproduce `docs/deep-analysis/golden/cam-2026-12-13.expected.json` from `cam-2026-12-13.landmarks.json` within the tolerances in that file: key times ±0.07 s, tempo ±0.15, spine ±1.5°, knees ±3°, head ±0.5 cm, hips ±5°, score exact, and each check's pass or fail exact. The fixture's roll, shift and ball track are given as inputs, so this test is pure maths.
2. **Club path cleaning:** interpolation over `cam-2026-12-13.clubhead.json` — no curve across gaps longer than 0.35 s; outliers dropped.
3. **Prompts:**
   - the system prompts mirror sides for a left-hander;
   - the schemas require every field;
   - the coach-result validator rejects a strong point on a failed check and a fix on a low-confidence check.
4. **Checks and benchmarks:** boundary values (for example a tempo of exactly 2.5 passes).
5. **Database:** a version-3 upgrade keeps round-1 data; backup round-trips analyses.
6. **E2E (`e2e/smoke.mjs`, AI faked):** run Deep analysis on `e2e/test-swing.webm` with a stubbed pose source; check the results page renders and the report prints to exactly one A4 page.
7. **Manual, on a phone:** run on Cam's `IMG_3730.mov`. It should land within the golden tolerances widened ×2 (different pose model), with a score of 3/9.

## Build order
1. `deepBenchmarks.ts`, `deepMetrics.ts` and the golden test (pure maths first).
2. Pose runner (`src/ai/deepAnalysis/pose.ts`) with the bundled model; coarse and fine passes; frame capture.
3. Camera correction, scale, impact (ball and audio).
4. Data model, version-3 upgrade, backup.
5. Results page without Claude: score, tracking check, table, chart.
6. Coach player.
7. Club locator (Claude) and path cleaning.
8. Coach writer (Claude) and validation.
9. Report page and print.
10. E2E and the phone test on Cam's clip.

## Out of scope (later)
- MP4 export of the coach player.
- Face-on analysis.
- Slow-motion support (would need the capture frame rate).
- Club speed and ball speed.
- Trends across sessions on the Progress screen.
- Basketball.

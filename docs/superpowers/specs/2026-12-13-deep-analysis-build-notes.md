# Deep analysis: build notes

Built 13/12/2026 from the design in `2026-12-13-deep-analysis-design.md` (this folder). These are the calls made where the spec was silent, unclear or wrong for real data, kept here because the build's working notes were deleted at the end. Each says what was decided, why, and what it costs if it turns out wrong.

## Decisions made during the build

In the order they were made. "Task N" is the step of the build order in the design.

- Task 0: Ruling: unzipped into an empty scratch folder first (untrusted-archive rule), then copied docs/ and src/ in with no-clobber; 26 files, all new, byte-identical — end state as asked — costs nothing if wrong.
- Task 0: Ruling: no subagents (as asked earlier); the final review will be a self-review — weaker than a fresh reviewer.
- Ruling: e2e stub seam window.__circledPoseStub in pose.ts, inert unless a Playwright init script sets it — test clip is a colour-bar pattern with no person or sound — cost if wrong: a few lines of test seam in the bundle.
- Ruling: Claude helper src/ai/deepAnalysis/claude.ts copies runSwingReview's SDK options and error mapping instead of refactoring swingReview.ts (prompt forbids touching it) — cost: small duplication.
- Ruling: impact with neither ball nor sound = frame after the top where hands come closest to their address position, impact confidence low — spec only covers audio alone — cost: rough impact on such clips, flagged low.
- Ruling: missing pose frames interpolated along time for smoothing/speed; >20% missing in a window stops with the spec message — cost: slight smoothing across short dropouts.
- Ruling: scale with no upright frame = legs method alone, normal confidence (session: legs agreed within 1%) — cost: unflagged scale error on odd clips.
- Ruling: backup v3 adds analyses, still reads v1-2; deleting a clip deletes its analysis — cost: none known.
- Ruling: CheckKey stays in prompts.ts; domain imports it (one source of truth) — cost: domain→ai type import.
- Task 1: Ruling: golden coverage assertion corrected from ≥35 to exactly 34 keys with stored tolerances (my count was wrong; no tolerance or expected value changed) — cost: none.
- Task 2: Ruling: WASM — copy and precache only vision_wasm_internal (classic build); forVisionTasks() never loads the _module_ build unless asked, which would add 15 MB for nothing — cost: none unless a future MediaPipe changes its default.
- Task 2: Ruling: findSwingWindows ignores blocks under 3 coarse samples and bridges one missing-pose sample (spec silent on noise) — cost: a swing with hands up \< 0.3 s is missed (no real swing is that short).
- Task 2: Ruling: pose model checksum pinned in scripts/fetch-pose-model.mjs (sha256 4eaa5eb7…) so an upstream change fails loudly — cost: one edit if Google updates "latest".
- Task 2: Ruling: the coarse and fine pass loops live in run.ts (Task 5), where they also need Task 3's pixel checks — cost: Task 2's pass loop verified in Task 5 instead.
- Task 2: Ruling: medianStep was written before its test; test added after, then proven by a deliberate break (fails) and restore (passes).
- Task 3: Ruling: grass-line refit repeats drop-and-refit until no more points drop (max 10 passes), and a line needs 12 columns after the drops — spec 4 says "fit, drop points more than 10 px away, refit"; one pass let 7 sunlit-leaf columns ~200 px (1920-scale) off drag the first fit so far that only a 125 px stretch of real grass survived and the tilt came out 0.08° wrong; on a clean frame the second pass keeps the same points so the result is the spec's — cost if wrong: none on clean frames.
- Task 3: Ruling: findSwingWindows merges up-blocks less than 1.5 s apart into one swing — spec 2 says "each block of up frames is one swing", but the golden clip's single swing makes two blocks (top 348–396, finish 420–510; 0.8 s apart) because the hands drop below shoulder+50 px through impact; the Task 2 code would have reported 2 swings — cost if wrong: two real swings under 1.5 s apart would merge (not physically possible: the golfer has to set up again). Test: golden coarse samples give exactly 1 window covering address 294 to finish 457.
- Task 3: Ruling: the strike-sound peak only counts when its 10 ms RMS is at least 3 times the median window in the ±0.3 s search range — spec 5.5 gives no minimum, so a swing with no strike (practice swing, silent clip) would still 'find' the loudest hiss — cost if wrong: a very quiet strike in a noisy place is ignored, impact then rests on the ball (normal) or the pose (low).
- Task 3: Ruling: upright frame also needs the hands below the shoulders — spec 5.1a says knees within 15° and still for 0.5 s, but the knees are already straight at the finish and the hands are up by the head there, which would spoil the top of the mask; golden gives frame 512 (17.07 s), inside the session's 16.8–17.8 s — cost if wrong: a golfer who stands with the club held up never gets the upright method; the legs method then sets the scale (normal confidence).
- Task 3: Ruling: crown = first mask row in columns within ±60 px (scaled) of the ear midpoint, as calib.py did — spec 5.1a says only "top of the segmentation mask" — cost if wrong: none for a head-up stance.
- Task 3: Ruling: impact with no ball and no sound = the frame of closest hand approach to the address position inside the first stretch (≥ 0.1 s) where the hands are below the shoulder line after the top — golden: 13.767 s against the ball's 13.75 s; also centres the ±0.3 s sound search when the ball isn't found — cost if wrong: impact time off by a frame or two, already marked low.
- Task 3: Ruling: with sound alone, the impact frame is the frame the strike falls in (floor(t × fps)) — golden 13.765 s → frame 412, the same frame as the ball method — cost if wrong: one frame.
- Task 3: Ruling: tap fallback colour = median of the 5 × 5 pixels under the tap; match within hue ±15°, saturation ±0.25, value ±0.3 (white-ish taps: saturation ≤ tapped + 0.1, value ±0.2); nearest blob of that colour within ±60 px (scaled) — spec 7 only says "ask the golfer to tap it" — cost if wrong: a tapped ball isn't followed, impact falls back to sound or body (low).
- Task 3: Ruling: the 8% scale rule compares the legs with the upright height (|a − b| / a) — spec 5.1 says "differ by more than 8%" without a base — cost if wrong: a borderline 8% case flips between upright and mean.
- Task 4: Ruling: DeepAnalysis has a `coach` step record (status, model, tokens) beside the spec's `club` — the spec lists `coaching` (result or null) and `club` only, but Finish when online must know whether writing the coaching is pending, failed or done — cost if wrong: one extra field.
- Task 4: Ruling: DeepSwing also stores impactSource, scaleMethod, the ball's address spot, per-frame ball track and colour, and keyFrames.address [first, last] — the spec's list names ball/keyFrames without their shape; these feed the tracking check, the coach player and "Where these numbers come from" — cost if wrong: a few hundred bytes per swing.
- Task 4: Ruling: clip deletion moved into actions.deleteClip (one transaction: reviews, analyses, clip); the confirm now says "Delete this swing, its reviews and its deep analysis?" — spec "Data model" implies analyses belong to a clip; leaving them orphaned would keep them in backups — cost if wrong: none.
- Task 4: Ruling: importing a v1–2 backup clears analyses on the phone, like reviews — import already means "replace all data except videos and the key" — cost if wrong: analyses of clips still on the phone are lost on restoring an old backup (they can be run again).
- Task 5: Ruling: provisional leg lengths come from the frames before the first up frame, then are measured again on the address frames — spec 5.1b says "at address" but the address frames are found from the scale — cost: none on the golden (exact).
- Task 5: Ruling: the measured mat shift is re-referenced to the address mean, and the ball reference is its mean at address (or its first sighting minus the mat shift) — spec 4 names no reference frame; every measure is a difference or an angle, so the reference cancels — cost: none.
- Task 5: Ruling: the horizon for the depth ratio comes from the nearest frame that has a grass line; the feet are the lowest heel or toe point, else the lowest ankle — spec 5.1a assumes both exist on the frame — cost: a pixel or two on frames with no grass line.
- Task 5: Ruling: a slow-motion window stops the whole run; other windows that can't be measured are skipped; if none can, the first window's error is shown — spec 6.9 is silent on partly failed clips — cost: one bad swing hides behind good ones (by design).
- Task 5: Ruling: the tap prompt shows the middle of the address window; after a tap the ball is followed again from there; the ball flight frames are read again after measuring; the fine pass reuses the coarse pass's poses — spec 7 says "on the address frame" — cost: none.
- Task 5: Ruling: the run lives outside React (runStore): leaving the page doesn't stop it, React's double-started effects can't start it twice, and only one runs at a time — spec "User flow" 2 is silent — cost: a second clip waits for the first.
- Task 5: Ruling: PRO_TIMING is the middle of the pro ranges (0.825 s back, 0.275 s down); the timing caption rounds to whole numbers ("about 2 times faster") — spec 11/12 give ranges — cost: none.
- Task 5: Ruling: the tracking stills share one crop around the golfer and the ball at 3:4, ball ring on Set-up and Top; low-confidence notes under the score use fixed plain sentences (roughNotes) — spec 3.2 gives no layout — cost: none.
- Task 5: Ruling: new golfer-facing messages: "We couldn't read this video on this phone. Try filming it again."; "Body tracking couldn't start on this phone. Close the app, open it again and retry."; "Deep analysis needs a video, not a photo."; "Deep analysis needs normal speed." (spec's words plus a full stop); "Add your height first." — the spec words only face-on and slow motion — cost: wording only.
- Task 5: Ruling: the first run starts only on the swing page (it asks "Filmed in slow motion?"); the results page offers Run again only when an analysis exists — spec 5.5 puts the question on the card — cost: a golfer on the results page with no analysis goes back one page.
- Task 5: Ruling: the Deep analysis card sits after the coach's past reviews, not between the Ask the coach button and its results — spec "under the AI coach review card" — cost: a clip with many reviews pushes the card down.
- Task 5: Ruling: "About 20 US cents" shows only when a key is saved; without one the card says the measurements still come and the Claude steps wait — spec "Cost and time" — cost: none.
- Task 5: Ruling: frame rate = the median step, then the mean of the steps within 25% of it — spec 1 says median; found in the browser run that WebM stores whole-millisecond times, so the median gave 30.3 fps, every 33rd frame was read twice and the finish moved early — test "reads 30 fps from a WebM…" RED (30.30) → GREEN — cost: none.
- Task 5: Ruling: parseHeightCm moved from deepMetrics to deepEligibility, so the swing page doesn't load the measuring code (main chunk 556 → 541 kB; it was 534 kB before Task 5) — cost: none.
- Task 6: Ruling: live numbers saved per frame on DeepSwing.live (spine, both knees, head cm, hip turn ± back/open), rounded to 0.1 with −0 stored as 0 — spec 11 needs a number on every frame and a backup file can't keep −0 — costs ~1,500 numbers per swing in the saved analysis and backups.
- Task 6: Ruling: timings the spec leaves open follow render.py — Impact pill 0.3 s, result card 1 s easing over 0.12 s, burst 0.4 s, path held 2 s after the finish then faded over 0.6 s — cosmetic if wrong.
- Task 6: Ruling: no white screen pulse with the result card (render.py strobed at 3 Hz) — a flashing screen is a photosensitivity risk and the card alone meets spec 11 — none.
- Task 6: Ruling: live angles follow the swing to the finish then hold; head and hip show from takeaway and hold at impact; backswing timer stops at the top, downswing at impact, rhythm after impact — as render.py — small if wrong.
- Task 6: Ruling: checks appear in the order they're judged (takeaway, top, impact; table order within each), detail "your number · pros \<pro text>" — cosmetic.
- Task 6: Ruling: on the dark panel the tick and cross sit on a paper disc (course tick, mark cross) — course and mark on ink are under 3:1 contrast and no new colours are allowed — cosmetic.
- Task 6: Ruling: the player follows the swing picked on the page: opens at its window start, "Back to start" returns there, frame step is 1/fps (VideoControls gained optional startS and frameS; the clip and compare screens keep 0 and 1/30) — small.
- Task 6: Ruling: controls sit between the video and the dark panel, so play and step stay beside the video on a phone; the panel's live and checks area scrolls on its own (max 45dvh) for "scrollable on small phones"; the video is at most 52dvh tall — layout only.
- Task 6: Ruling: lines never draw thinner than 2.5 CSS px on the player (a weight on the drawing functions), canvas at most 2 device pixels per CSS pixel — cosmetic and memory.
- Task 6: Ruling: the clubhead dot shows wherever the path has a point up to the finish, including at address (render.py only after takeaway) — cosmetic.
- Task 6: Ruling: launch line only when the ball was seen in the air 2 or more times (spec 7), growing frame by frame from the ball at impact — found while wiring the player, fixed test-first.
- Task 6: Ruling: phase pill from existing tokens (highlight while the club moves, mark at impact, course-light at finish, quiet at address and done); the result card is aria-hidden because the score and table carry the same facts — cosmetic.
- Task 7: Ruling: frame picking — the top's 0.1 s pace carries on until the every-frame part starts (the spec's 0.1 s part ends at downswing start + 0.1 s but every-frame starts at 60% of the downswing: a 0.57 s hole on a slow 1.117 s downswing; the session marked every 0.1 s there). Thinning: slow parts 0.2→0.3 s, then the top part 0.1→0.2→0.3 s, then every 2nd frame in the fast part; never thinner than 0.3 s (0.4 s breaks the path under the 0.35 s rule) — a few more frames, still ≤ 34.
- Task 7: Ruling: outlier rule — drop a mark only when the spec's test (jump > 3 × hands' movement + 40 px from both neighbours) holds AND it sits farther from its neighbours' time-interpolated point than they are apart + 40 px (scaled), worst first, re-checked. The literal rule drops 7 of the 31 real golden marks (318, 324, 330, 336, 406, 408, 409): the club whips round while the hands stall — a wrong mark near the club's own path survives and bends the drawing only.
- Task 7: Ruling: a dropped mark is a gap; end marks are never dropped ("both neighbours"); unknown hands count as still; usable statuses are visible and blurred — drawing only.
- Task 7: Ruling: Claude marks the best swing only (spec 6.9's best, the swing the coach writer gets), one call per analysis as "Cost and time" assumes — other swings show no club path; the page says which swing has it.
- Task 7: Ruling: a failed club step (any error but Cancel) keeps the phone's results, saves the step as pending with the reason in a new optional ClaudeStep.message, shown in role="alert"; a call that came back unusable adds nothing to costCents (as runSwingReview) — cost under-reported in that case.
- Task 7: Ruling: the key is read by runStore through a new RunDeps.apiKey() when a run starts and passed as RunInput.apiKey; no key, offline or a failed read means the step waits — none.
- Task 7: Ruling: readLocatorReply is defensive: visible with a negative position → hidden, outside the crop → offFrame, unknown or repeated index, bad status or non-number x skipped, bad confidence → low, nothing usable → ReviewError "unexpected format" — small.
- Task 7: Ruling: Claude's picture: crop scaled to a 768 px long side less margins for labels (left 44, top 22) and caption (bottom 26), yellow grid 0.9 alpha, bold red 12 px labels, bold 14 px caption, JPEG 0.85 — cosmetic. Browser check: tall crop 331 × 768, wide 768 × 383, about 80 KB a frame.
- Task 8: Ruling: the given COACH_SCHEMA's minItems 2/3 and maxItems would get a 400 from structured outputs on every call (docs, JSON Schema limitations: no array limits beyond minItems 0 or 1). askClaude now sends every schema through the SDK's transformJSONSchema, which moves those limits into the field's description; prompts.ts and its packaged tests stay as given and validateCoaching enforces the counts in code — none (the locator schema keeps its meaning).
- Task 8: Ruling: a rejected coaching reply is retried once with the same prompt plus "Your last answer broke these rules: …" — prompts.ts wording stays as given and the note says what to fix — if wrong, the retry repeats the mistake and the numbers-only fallback shows.
- Task 8: Ruling: the 2 strong points must be on different checks — spec 10 wants two things done well; one check twice is one thing — costs a retry when Claude repeats a check.
- Task 8: Ruling: check keys, library ids and 'none' match case-insensitively; the validator returns a clean copy — structured outputs don't promise enum casing — none.
- Task 8: Ruling: when the rules can't be met (all 9 passed, fewer than 2 passed, or only the low-confidence hip checks failed) the coach call is skipped: status 'failed' with a plain reason, no cost, not offered again by Finish — such a call can't pass validation and only spends the golfer's money — if wrong, that golfer gets the table but no coaching text.
- Task 8: Ruling: two failed validations → coach 'failed' with "Claude’s coaching didn’t match your numbers, so we left it out. The numbers above still stand.", tokens still counted — never show unvalidated text (spec 10); the money was spent — none.
- Task 8: Ruling: coaching shows on the best swing only; other swings point to it — spec 6.9 coaches the best swing — none.
- Task 8: Ruling: Finish when online reopens the clip at the saved frame rate, only when the club is pending; the progress view replaces the results while it runs — frame numbers stay those of the first run — none.
- Task 8: Ruling: RunInput gains stage, from the profile at both call sites — coachSystemPrompt needs it — none.
- Task 8: Ruling: the drill button reads Add to this week: “\<library drill name>” — Claude's name for the drill can differ from the library drill that is added — none.
- Task 8: Ruling: cost line "Claude cost about US{x}¢ for this analysis." to one decimal, as the review card — consistency — none.
- Task 8: Ruling: fixed outside the brief: openVideoFrames.close() drops the src and calls load() before removing the element — the browser check showed the tracking stills' closed video asking for its released URL (ERR_FILE_NOT_FOUND in 3 of 7 runs, 0 of 4 after), and on a phone it keeps a decoder busy — no unit test (only a real media element shows it); Task 10's e2e counts console errors.
- Task 9: Ruling: the report's model (report.ts) lives in src/components beside overlay.ts, not src/domain — it formats for display (dates, units, captions) — if wrong, a file move.
- Task 9: Ruling: the coaching sits in 2 columns (strong points and the fix; drills and how-to-check), as the example PDF — the width is what lets long coaching fit — none.
- Task 9: Ruling: coaching text shrinks from 12 px in 0.5 px steps to an 8 px floor until the page fits, measured on the device and again after the fonts load — Claude's text varies in length and spec 12 wants one page — if wrong, very long coaching prints small.
- Task 9: Ruling: fixed outside the brief: validateCoaching sends back text more than a fifth over the prompt's word limits (drill name 5 and reps 8 words are ours; the prompt gives no number), with a test that the limits match the prompt's words — browser check: 2× over (110-word fix) clipped the sources even at 8.5 px; a fifth over every limit in long words fits at 8 px — if wrong, a reply that far over costs a second paid call, or the golfer gets the numbers without coaching.
- Task 9: Ruling: the results page links to the report as "Your player report / One A4 page to save as a PDF"; Save report as PDF calls window.print() and stays disabled until the stills are drawn — spec flow 3.8; printing early would print blank stills — none.
- Task 9: Ruling: the stills show white body lines (dark outline) and the accent club path only, 1.6× heavier than on screen; no ball ring or impact burst — spec 12 lists lines and club path; thin lines faded in print — none.
- Task 9: Ruling: still crop = body, ball and club path up to impact, padded 8%, at 5:7 — spec 12 "cropped to the ball and feet" with the path in view — if wrong, a little more grass shows.
- Task 9: Ruling: the report uses the clip's date, the best swing ("best of N swings" in the subtitle when there are several), "Your swing" when no name is set, and sets the page title to "\<name> - Golf player report - \<d Month yyyy>" so the saved PDF gets that name — none.
- Task 9: Ruling: sources show short labels (new BENCHMARK_SOURCES[].short) as links, with the look-up date — full titles would take about 6 lines — none.
- Task 9: Ruling: TimingChart's legend size is 0.875em instead of text-sm so it scales with the report's 12 px base (unchanged on the results page); the app's nav and status strip are print:hidden — none.
- Task 10: Ruling: the e2e pose stub plays the golden swing at double speed (frames 270 + 2 × k) scaled into the 480 × 640 test clip — the test clip is only 3 s, too short for the golden swing at normal speed — if wrong, nothing: the e2e checks the flow (its score is 6/9, not the golden 3/9); the golden unit test checks the numbers.
- Task 10: Ruling: the fake coach reply is built from the prompt's own check rows (strong points from the first two passed checks, the fix from the first failed normal-confidence check) — so it passes validateCoaching whatever numbers the stub gives — none.
- Task 10: Ruling: the e2e fails on console errors as well as page errors — catches the released-video class of bug from Task 8 — if wrong, a harmless console message in a later change fails the smoke test.
- Task 10: Ruling: fixed outside the brief: the round-2 bag check in e2e/smoke.mjs now waits up to 5 s for Settings to read the bag back — it counted the link the moment the heading appeared, racing the bag's database read (Settings draws "No carries yet" until the read finishes); it failed once in the final pass and passed with the wait — none: a real save failure still fails after 5 s.

## Decisions made in the upgrade of 22/12/2026

The design is `2026-12-22-deep-analysis-upgrade-design.md` (this folder). These are the calls it doesn't explain.

- Upgrade: Ruling: built on the branch before the owner had seen the design — nothing is published until they say so — if wrong, the commits are reverted.
- Upgrade: Ruling: Deep analysis has its own model constant and the quick AI coach keeps its own — only Deep analysis was asked about — if wrong, one constant.
- Upgrade: Ruling: effort is set to medium in the code, not left to the default, which differs between models — the model guide says to start there — if wrong, a run costs a little more at high.
- Upgrade: Ruling: a reply that couldn't be made to fit the schema is asked for once more, and both are counted — the API documents that asking again can work — if wrong, one extra paid call before the golfer is told.
- Upgrade: Ruling: halfway back and halfway down are the closer of the two frames either side of the hands passing the hips; golden frames 328 and 406 — read off the raw data — if wrong, the still is one frame out.
- Upgrade: Ruling: a bad "what Claude saw" note is dropped, never sent back — notes are an extra, and a second call would cost money — if wrong, the golfer sees fewer notes.
- Upgrade: Ruling: `pipelineVersion` 2 marks changes in the Claude steps as well as the measuring, and results with nothing from Claude yet aren't called older — if wrong, the "updated since" note shows when it shouldn't, or doesn't.
- Upgrade: Ruling: the spend limit and empty credit are told apart from other bad requests by Anthropic's own words, because the API gives them no code — if those words change, the golfer sees Anthropic's wording again.
- Upgrade: Ruling: the smoke test works out where the clubhead is on each still separately from the app's code, and fails if a saved mark is more than 3 px from it — a mistake in turning still pixels into video pixels would otherwise pass — none.
- Upgrade: Ruling: while a new run waits, the earlier results are shown whole, not mixed with the new numbers — their coaching was only checked against their own numbers — if wrong, the golfer waits for Finish to see a new club line that is already in.
- Upgrade: Ruling: a new run whose coaching failed the checks twice also waits, but only when it would replace coaching — the harm to the golfer is the same as at the spend limit — if wrong, they are offered a retry (about 10 US cents) they don't need.

## Findings

- Upgrade: Finding: the crop that was live cut off 2 of the golden swing's 31 clubhead positions, and 9 of 30 with a club 25% longer (about a driver). A cause in our pictures, not in how Claude reads them. How much it changed real runs isn't known.
- Upgrade: Finding: a slow swing was cut to 26 stills, and the line drawn through them was 14.4 px out on average even with every mark perfect.
- Upgrade: Finding: the clean-up of the club marks (spec 8.4) catches only the wildest wrong ones. On the golden swing with 1 mark in 10 put 200 px out, it kept 2.9 of 3.7; at 80 px out, nearly all. Before the upgrade it kept more (2.0 of 2.1). It rarely drops a good one: with a club 25% longer, one mark just after impact. Left as it is, because tightening it needs marks from real runs. A kink in the drawn line is the sign to look for.
- Task 5: Finding: the golden finish (frame 457, 15.233 s) is set by a one-frame glitch in the session's shake data (frame 457 shift [30.5, 2.2] against about [8.5, −41.4] either side; also 479). With those two frames smoothed, reference maths gives finish 446 (14.867 s). Golden file and code left unchanged (the golden is the gate). Expect about 14.87 s on a real run; the finish isn't used by any check or the score. Worth knowing for the spec 13.7 test.

## Fixed in the final review

The final review was a self-review by the builder, not a fresh reviewer.

- Final: fixed Cancel could hang behind a video seek that never settles, blocking every later run — runStore.test "stops on Cancel even when the run is stuck waiting on the video, and never saves what it returns later" RED→GREEN, suite 363/363
- Final: fixed restoring a backup on a new or wiped phone could attach an old deep analysis to the next swing filmed (clip numbers restart at 1) — db.test "leaves out an analysis whose swing isn't on this phone, so a new swing never shows an old one's results" RED→GREEN, suite 363/363
- Fixed after the review, as asked: restoring a backup on a new or wiped phone brought AI swing reviews back unfiltered, so the next swing filmed could show an old review (round-1 code, same cause as the deep-analysis fix) — db.test "leaves out an AI review whose swing isn’t on this phone, so a new swing never shows an old one’s review" RED→GREEN, suite 365/365
- Before publishing (prompt-loop and red-team review): the Deep analysis card now says before Run that Claude gets about 30 still pictures and the numbers, never the video — it only said the video stays on the phone; smoke-test check RED→GREEN.
- Before publishing: the smoke test fails on any request to a site other than the app and Claude (shown to catch a banned address first), and the club-path code no longer names the owner.

- Upgrade review (a self-review): fixed results whose coaching Claude was never asked for being called older — claudeSteps.test "tell a step Claude was never asked for from one it tried" RED→GREEN.
- Upgrade review: fixed the golfer seeing Anthropic's raw error when their spend limit is reached or their credit runs out — claude.test "says what to do when …" (4 cases) RED→GREEN.
- Upgrade, before publishing: fixed Run again wiping the earlier coaching and club line when Claude couldn't finish — deepRuns.test (5 cases) and db.test "keeps a clip's coaching while a new run waits for Claude …" RED→GREEN; smoke test with the spend limit reached.
- Upgrade, before publishing: fixed the page landing far down the earlier results when a run ended, if it had been reloaded — the smoke test's "out of view" check fails on the build without the fix and passes with it.

## Small things left for later

- Upgrade: minor (deferred): the quick AI coach still shows Anthropic's raw error in those two cases; its code was out of bounds for this work.
- Upgrade: minor (deferred): if a second model takes over part-way through a reply, the first one's share isn't in "Claude cost about…".
- Upgrade: minor (deferred): a swing with no pause at the top would show "Downswing" after "Show me: Top".
- Final: minor (deferred): "Hips face the target" shows "-3°" with a hyphen, not a true minus sign.
- Final: minor (deferred): "Where these numbers come from" always says the picture was levelled using the grass, even when no grass line was found.
- Final: minor (deferred): the report's colour legend follows the profile's handedness, not the handedness saved with the analysis (differs only if it's changed after a run).
- Final: minor (deferred): "Add to this week" on a drill and the inline height Save show no message if the phone's database write fails.
- Final: minor (deferred): after Cancel, a run stuck on the video keeps its video and pose model in memory until the browser gives up on the seek.

## Not known yet

These need a real iPhone: see the manual test in section 13.7 of the design.

- Upgrade: how much closer the club line is, what a run costs and how long it takes, all from a real Claude call. None has been made with the new pictures. The test is in the upgrade design under "Not proven".
- Task 9: not known yet: whether iPhone Safari's Save to Files honours @page A4 with margin 0 and print-color-adjust — needs a real iPhone (spec 13.7) — if not, the PDF may get margins or a white background.
- Whether iPhone Safari reliably fires the video's `loadeddata` and `seeked` events as the app steps through the frames — if not, a run stalls on the video (Cancel still stops it).
- How long a run takes on a phone, and whether memory holds with the pose model (9.4 MB) and the MediaPipe engine (14.8 MB) loaded.
- The app now keeps about 25 MB for offline use, most of it the pose model and engine, so the first open after this update is a bigger download.
- Whether "Save report as PDF" works inside the home-screen app: printing has often done nothing in iPhone home-screen web apps. If it does nothing, open the report in Safari itself.

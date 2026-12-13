# The prompt series behind Deep analysis

Cam ran these five prompts in one Claude session on 13 December 2026, on `IMG_3730.mov` (iPhone 16, 1080 × 1920, 30 fps, 28.7 s, one 7-iron-length swing, left-handed, filmed from behind). Deep analysis in Circled runs the same series automatically, on the phone, when **Deep analysis** is tapped on a swing clip.

Each prompt is quoted word for word, followed by what it becomes in the app and what the session taught.

---

## 1. Track

> I'm uploading a phone video of me playing golf. Use code to read it. Track my body in every third frame so it finishes in a few minutes: shoulders, elbows, wrists, hips, knees and ankles. Track the ball or the club too. Try a pose tracking library first. If it will not install, pull 40 still frames and find the points yourself. Show me 3 frames with the lines drawn on my body and the ball marked so I can check them. Do not judge anything yet.

**In the app:** pipeline stages 1–3 and 8 in the spec: find the swing on every third frame, then track every frame in the swing window. The results screen opens with three **tracking check** frames (address, top, impact) before any scores.

**Learned:**
- MediaPipe Pose found the golfer in 862 of 862 frames. Treat each frame on its own (image mode). Tracking mode carried poses between frames and lagged in the fast downswing.
- A yellow range ball is easy to find by colour (hue 36–66°, saturation ≥ 0.59). The grass edge is a paler yellow-green and fooled a looser colour range.
- The ball often hides behind the clubhead at address. One missed frame does not mean the ball was hit; "hit" means it never comes back.
- Automatic club-shaft detection (straight lines from the hands) was right only about half the time. It failed when the shaft pointed at the camera, lay along the legs, or was behind the head. The clubhead was then placed by eye on 37 gridded frames, which is the approach the app copies with Claude (spec 8).

## 2. Measure

> I am 6ft tall. Use that to turn pixels into inches. Now measure what matters most in golf. In golf that is spine angle, knee bend, how far the head moves, hip turn and the time of the backswing against the downswing. In basketball it is release angle, how high the ball goes, makes and misses. Put every number in one table, one row per swing or shot. If there is more than one, mark the best and the worst and tell me in one line what is different between them.

**In the app:** spec sections 4–6. Height comes from the profile in cm (Circled is metric). Basketball is out of scope. One row per swing, with best and worst marked when a clip has more than one swing (spec 6.9).

**Learned:**
- Scale: standing upright after the swing, the golfer had stepped forward, so they looked 17% smaller. Carry the scale back to address using how far the feet sit below the horizon. Leg lengths at address agreed within 1%. The torso did not agree, because the camera was about 25° round from a true down-the-line view.
- The phone was tilted about 2° (measured from the horizon). Level every angle first.
- The handheld phone drifted about 25 px during the swing, which showed up as about 5 cm of fake head movement. Remove it using something that doesn't move, such as the ball on the mat.
- The first downswing reading (1.18 s) looked too slow. The cause was a pause at the top: hands highest at 12.57 s, still until about 12.67 s. Time the backswing, the pause and the downswing separately.
- Check for slow motion: the strike sound (a sharp peak at 13.76 s) landed on the same frame the ball disappeared, which proved the clip was real time.
- Hip turn is the least reliable measure. Two methods gave 18–28°, so it is shown as low confidence.

## 3. Compare

> Use web search to find what the same numbers look like for good players in golf from 3 trusted coaching sources. Build a simple table: my number, an average amateur, a pro. Mark each row green, yellow or red. Then tell me which well-known player my style is closest to and why, in 2 lines. Finish with my 2 strong points and the 1 fix that will help most, in plain words a beginner can follow. No medical advice.

**In the app:** the benchmark table is built in (`docs/deep-analysis/benchmarks.json`, sourced from TPI, GOLFTEC, Tour Tempo and published studies, retrieved 13/12/2026), so each analysis doesn't need a web search. Each check is a pass or a fail; yellow from the session became a pass rule with a clear threshold (spec 7). The style match, strong points and fix come from the coach-writer Claude call (spec 10).

## 4. Coach video

> Now make the coach video. Draw on top of my original clip: lines along my arms, back and legs, a dot on each joint and the path of the ball or club as a bright curve. On the right add a dark panel with the sport, the live numbers and a green or red mark for each check. When a swing or shot ends, flash its result on screen for one second. Size 1080 by 1350, same length as my clip. Export it as an MP4 file.

**In the app (Cam's choice, 13/12/2026):** a **live overlay player** instead of an exported MP4. The clip plays with the lines, joint dots, clubhead curve, ball ring and launch line drawn on a canvas over the video. The dark panel sits under the video (a phone screen is too narrow for a side panel), and the result flashes for one second at the finish (spec 11). An MP4 export is not in this version.

## 5. Report

> Make a one-page player report as a PDF. Dark background, white text, one bright accent color. Top: player name , sport, date and the session score in big type. Middle: the table against the pros, a small chart of the session and 3 still frames with the lines drawn on. Bottom: 2 strong points, 1 main fix and 3 drills for next week with how many reps. Keep the words simple enough for a 12-year-old.

**In the app:** a print-ready report page, saved as a PDF through the phone's share sheet (spec 12). See `examples/player-report.pdf` for the session's version.

## 6. Package

> Now I want you to package up this series of prompts so that I can use it to build into the circles golf app that I created. So I can have this analysis done when I select "deep analysis" on my swing sessions in the app

**Decisions (asked and answered 13/12/2026):** run on the phone; Claude marks the clubhead; live overlay player.

## Session results (the golden test)

| Check | Cam | Pass? |
|---|---|---|
| Bend over at the start | 36° | ✓ |
| Head stays still | 4 cm | ✓ |
| Back knee straightens going back | 12° straighter | ✓ |
| Time to swing back | 2.03 s | ✗ |
| Time to swing down | 1.08 s | ✗ |
| Rhythm | 1.9 to 1 | ✗ |
| Stay bent over until you hit | stood up 9° | ✗ |
| Hips turn going back | 18–28° | ✗ |
| Hips face the target when you hit | 13° | ✗ |
| **Score** | **3/9** | |

`golden/cam-2026-12-13.expected.json` holds the exact values the app's maths must reproduce from `golden/cam-2026-12-13.landmarks.json`. They differ slightly from this table (for example tempo 1.85, not 1.88) because the app uses the simpler smoothing written in the spec.

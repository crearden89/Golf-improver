# Deep analysis upgrade: a closer club line, and coaching that looks at the swing

Written 22/12/2026. It changes parts of `2026-12-13-deep-analysis-design.md` ("the spec"); everything it doesn't mention stays as that document says. Built on the branch and not published. The design was the builder's call, made so there was something to judge; the owner decides whether it is published.

## What was asked, and why

The request: improve Deep analysis using what the newest model does better. Its release notes point to better reading of pictures and positions, so that is where this goes.

Two things today hold the results back, and both are ours to fix:

1. **The club line can cut corners.** Claude gets few, small pictures, and some of them cut the club off.
2. **The coaching never sees the swing.** It is written from nine numbers alone.

## What was measured first

On the golden swing (1080 × 1920, 30 frames a second, a 7-iron):

| | Today | This design |
| --- | --- | --- |
| Clubhead positions cut off by the crop | 2 of 31, and 5 more within 40 px of its edge | 0 of 31, at least 180 px of room |
| The same, stretched for a club 25% longer (about a driver) | 9 of the 30 that are in the video | 0 of 30, at least 51 px of room |
| Size of each still | 346 × 768 px, 41% of full size | 811 × 1280 px, 70% of full size |
| Stills of this swing | 26 | 47, the spec's own pace |
| Average error of the drawn line if every mark is perfect | 14.4 px | 1.4 px |
| The same if every mark is 10 px out each way | 22.6 px | 12.6 px |

Pointing test: drawn golfers with the clubhead at a random spot, positions written down before the answers were opened. With a clear club, picture size and grid made no difference (about 1.5 px off either way). With a faint, blurred club, small stills were 5.6 px off on average and 26 px at worst; large ones 2.7 px and 10 px. The grid made no measurable difference. These are drawn pictures and small samples, not the app's own call on a real swing.

## Approaches

1. **Change the model name only.** Cheapest. Claude would still get small pictures with the club cut off, and the coaching still wouldn't look at the swing.
2. **Better pictures for the club, and key moments for the coach, in the same two calls.** Costs more per run. Keeps the spec's rule of two calls. **Chosen, by the builder.**
3. **Option 2 plus a second look:** Claude marks the club, then gets close-ups of the hard frames. Probably the closest line, but it is a third call, takes longer and costs more. Kept as a later option, once a real run shows it's needed.

## The design

### The Claude call

- Deep analysis uses the newest model through its own constant, `DEEP_MODEL`. The quick AI coach keeps `REVIEW_MODEL`: it wasn't part of the request.
- The reply is streamed, so a long wait doesn't look like a dead connection.
- The new model can stop without an answer that fits the schema. That reply is thrown away and the request is sent once more. A second failure is reported in plain words.
- The answer is read from the last block of text, because a hand-over to another model can leave an unfinished one before it.
- **Honest cost:** a call that was charged but couldn't be used now counts in "Claude cost about…". Before, it showed as free. A refusal counts only once Claude had started answering, which is when Anthropic charges for one.
- **When the money runs out:** reaching the monthly spend limit, or running out of credit, now says so and says what to do. A run costs about three times as much as before, so this is likelier, and the golfer used to see Anthropic's raw error.

### The club line (replaces spec 8.1 to 8.3 where they differ)

- **Crop:** half the golfer's height to each side and above, 20% below. The spec's 35% of the box's width is what cut the club off: a golfer is narrow, and a club isn't.
- **Size:** 1280 px on the long side, never enlarged.
- **Number:** up to 48 stills (was 34).
- **Grid:** still every 100 px, but labelled in the picture's own pixels, which is how the model reads positions best. The app turns them back into video pixels.
- One call, one size for every still.

### What the coach sees (adds to spec 10)

- Six clean stills with the coaching call: set-up, halfway back, top, halfway down, impact and finish. "Halfway" is when the hands are level with the hips. All six share one crop, so a change between them is a real one. A short line of text in front of each gives its name and time; nothing is drawn on the picture. A moment that can't be found is left out, not guessed.
- A new, optional list of up to three things Claude can see that the nine checks don't measure. Each belongs to one of those moments and is either worth keeping or for later. At most one is for later.
- **The one fix doesn't change.** It still rests on a measured check that failed and isn't a rough one. Claude may use the pictures to explain it.
- A note is dropped, with no second paid call, if it names a moment that wasn't sent, has a number or a measurement in it, in digits or in words (only the app measures), says left or right (only lead and trail are safe for a left-hander), is too long, or is a second one for later.
- If the pictures can't be drawn, the coaching is written from the numbers alone, as today.

### The results page

- A "What Claude saw" part after "How to tell it's working", marked as seen in the pictures and not measured. Each note has a button that takes the coach player to that moment. If Claude looked and had nothing to add, the page says that.
- The player names the moment it stops on. A video frame can start a hair before the time saved for it, so "Show me: Finish" first landed on "Follow-through".
- The play button follows the video. It used to stay on "Pause" when a clip ended, so playing it again took two taps.
- Older results say that Deep analysis has been updated since, and what running it again adds. Results Claude hasn't worked on yet don't.
- The one-page report stays as it is: it is already full.

### Running again (changes spec "User flow" 4)

- Run again used to replace the earlier results even when Claude couldn't finish: at the spend limit, the old coaching and club line were gone and nothing took their place. Now the earlier results stay until the new run has everything from Claude that they had.
- Until then the page, the report and the swing's page show the earlier results, whole. Old coaching is never put beside new numbers, because it was only checked against its own.
- A note at the top says the new run isn't finished, why, what it has cost so far, and offers "Finish when online". When a run ends, the page shows from the top, so the note is seen.
- Coaching that doesn't match the numbers twice (spec 10) used to end the step. When there are earlier results to lose, the new run waits instead, and finishing it asks for the coaching only.
- The new run is saved with the earlier one inside it, so there is still one saved analysis for each clip, backups carry both, and the version before this one can open it.

### Words and costs

- "About 30 still pictures" becomes "about 50".
- "About 20 US cents" becomes "About 50–70 US cents". This is worked out, not measured: about 63,000 tokens of club pictures is about 25 cents, the six coach pictures about 3, and the rest is Claude's thinking and writing. The app shows the real cost after each run.
- Settings says what US$5 pays for (about 50 reviews or 8 deep analyses), and now gives the Console's current address and the name of its Spend limits page.
- "Usually 30–90 seconds" becomes "This can take a few minutes", because the pictures are bigger and nothing has been timed.

## What this changes in the spec

| Spec | Was | Now |
| --- | --- | --- |
| 8.1 | at most 34 frames | at most 48 |
| 8.2 | crop: 35% of the box on every side | half the golfer's height to the sides and above, 20% below |
| 8.2 | 768 px long side | 1280 px |
| 8.2 and 8.3 | grid labels and answers in video pixels | in the picture's own pixels, turned back by the app |
| 10 | the coach gets numbers only | numbers and six stills |
| User flow 4 | running again replaces the results | it replaces them once Claude has finished the new ones |
| Cost and time | about 20 US cents, 30–90 seconds | about 50–70 US cents, a few minutes |

The wording of both prompts changes to match. The body tracking, the measuring, the nine checks and the golden test don't change.

## Not proven

- No real Claude call has been made with the new pictures: there is no key here. The sizes and counts above are measured, the drawn-picture test is a stand-in, and the real gain is not known yet.
- **The test:** analyse the same clip before and after, export a backup each time, and compare both saved club lines with the 31 positions marked by hand.

## Later, if wanted

- The second look at blurred frames (approach 3).
- The quick AI coach on the newest model.

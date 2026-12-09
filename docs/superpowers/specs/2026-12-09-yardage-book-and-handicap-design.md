# Round 2: yardage-book look, honour board, bag, new name, unofficial handicap

## Why
After the first screenshot walkthrough, the owner said the app looked like every generic AI-built app and asked for it to feel personal. The screenshots agreed: system font, white rounded cards on grey, one green, emoji icons. The owner also asked for an unofficial handicap calculator.

Choices the owner made:
- **Look:** a yardage book (chosen over Clubhouse, Night range and Sandbelt).
- **Personal touches:** honour board, your bag, a new app name. There is no photo or goal field, because the owner didn't pick it.
- **Privacy:** personal details live only in the phone's data, never in the code. The repository is to be made private.

## Done means
1. Nothing generic is left: no emoji icons, no system font, no white rounded cards on grey.
2. Every screen uses the yardage-book look, with no clipped text at 390 px wide.
3. Handicap figures match worked examples in the unit tests, including Golf Australia's Daily Handicap formula.
4. The honour board and bag fill from the owner's data on the phone.
5. Unit tests, the phone smoke test and the offline check all pass.
6. The owner sees a screenshot walkthrough before anything is published.

## Approaches considered (look)
| Look | What it is | Why it was or wasn't chosen |
|---|---|---|
| **Yardage book (chosen)** | Cream paper, ink, pencil marks, scorecard grids | Personal, golf-native, and the highest contrast in sun |
| Clubhouse | Bottle green, timber and gold, like a club honour board | Heavier and lower contrast. Its honour board idea is kept as one panel |
| Night range | Dark screens, high-vis yellow | Hard to read on course in full sun |
| Sandbelt | Sand, heath and gum-leaf colours | Risked reading as another tidy template |

## The look
- **Colours:**
  - paper #F4EEDF with a faint grain
  - ink #1E2A22, plus pencil grey for secondary text
  - pencil red #B42318 for marks and targets
  - course green #1F4D36 for buttons
  - a yellow highlighter only for "do this next"
  - body text contrast of at least 4.5:1
- **Fonts (bundled for offline use, via @fontsource):**
  - Barlow Condensed for numbers, labels and headings
  - Atkinson Hyperlegible for body text
  - Caveat for the occasional pencil note
- **Layout:**
  - ruled lines and dotted leaders instead of floating cards
  - squarer corners and no shadows
  - a running head on each page
- **Signature pieces:**
  - **Scorecard grids:** circle = under par, square = bogey, double square = double bogey or worse.
  - **Hole page:** a hole sketch with the hole number, par and stroke index.
  - **Icons:** hand-drawn SVG icons replace every emoji and symbol.
  - **Navigation:** notebook-tab navigation.
- **Voice:** short coaching lines built on the golfer's own numbers.

## Honour board
`src/domain/honours.ts` works out the golfer's records from their rounds, each with a date, course and link:
- **Firsts:** first rounds under 100, 90, 80 and 75; first par, birdie and eagle.
- **Bests:** lowest 18-hole and 9-hole scores; fewest putts; most fairways; lowest handicap.

It is shown at the top of Progress as a green-and-gold panel. Saving a round reports any new entries, the same way it reports a promotion.

## Bag
- Clubs with their carry distance in metres, stored on the phone in the profile. The starting set is the standard one and can be edited.
- It has its own screen, reached from Settings.
- The hole page has a Bag button with a picker for a given distance to the flag.
- The distance and wedge drills show the golfer's carries.

## New name
The owner picks one from a shortlist at the checkpoint. It must not be personal, because the web address is public. The chosen name updates the manifest, the page title, the wordmark and the icon.

## Unofficial handicap (Golf Australia rules, as changed 02/10/2025)
- **Handicap:** the average of the lowest 8 of the last 20 Score Differentials.
  - With 3 to 19 scores, the WHS table applies: 3 → lowest 1 −2.0; 4 → lowest 1 −1.0; 5 → lowest 1; 6 → average of lowest 2 −1.0; 7–8 → 2; 9–11 → 3; 12–14 → 4; 15–16 → 5; 17–18 → 6; 19 → 7.
  - Rounded to 0.1, with a maximum of 54.0. A golfer needs three 18-hole scores for a first handicap.
- **Score Differential:** 113 ÷ Slope × (adjusted score − Scratch Rating), rounded to 0.1. PCC is taken as 0, because the app can't know it.
- **Adjusted score:** each hole is capped at net double bogey (par + 2 + shots received). With no handicap yet, the cap is par + 5.
- **Daily Handicap:** ((handicap × Slope ÷ 113) + (Scratch Rating − par)) × 0.93 × consistency factor, rounded to a whole number.
  - The consistency factor is 0.9986 for men and boys and 1.0483 for women and girls. The app asks which applies.
  - For 9 holes, the formula uses half the handicap and the 9-hole ratings.
- **9-hole scores:** two 9-hole scores combine into one 18-hole score.
- **Exceptional score:** a differential 7.0 or more below the handicap takes −1.0 off the last 20 differentials; 10.0 or more takes −2.0. Exceptional scores are cumulative.
- **Caps (from 20 scores on):** measured against the lowest handicap of the previous 365 days. Any rise beyond 3.0 above it is halved, and the handicap can never sit more than 5.0 above it.

### Inputs
- **Per course:** tees, Scratch Rating, Slope Rating, and stroke index. Stroke index is entered by tapping the holes from hardest to easiest.
- **Missing ratings:** rounds at courses without ratings are listed with an "Add ratings" link.

### Screens
- **Handicap:**
  - the index, marked unofficial, its change, and which scores count
  - the Daily Handicap at a chosen course, the score that plays to it, and the score that would lower the index
  - a trend chart
  - the last 20 scores
  - "Add a past score"
  - an explanation of how it is worked out
- **Today:** one line showing the index.
- **Round summary:** the Daily Handicap, the holes trimmed to net double bogey, the differential, and whether it counts.

### Assumptions
- **9-hole ratings:** if they aren't entered, they are half the 18-hole Scratch Rating, with the same Slope.
- **Combining nines:** they are paired in date order. Scores and Scratch Ratings are added, and the two Slopes are averaged.
- **Net double bogey:** uses the Daily Handicap, which includes the 0.93.
- **Typed past scores:** taken as already adjusted.
- **PCC:** 0.
- **No stroke index:** the extra shots go on the holes where they matter most, and the round is marked approximate.

## Sources
- MiClub help, "Golf Australia CONNECT – How Daily Handicaps are calculated"
- Golf Australia, "WHS reference guide for Australian administrators", 01/01/2026
- GolfLink help articles on handicaps under 20 rounds, exceptional scores and first handicaps
- USGA Rules of Handicapping 5.2a, and the USGA page on the soft cap and hard cap

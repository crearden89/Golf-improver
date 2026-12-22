# Circled

A pencil circle round a good score. Circled is a phone app that takes you from shooting 100+ down the stages: **break 100, then 90, then 80, then 75**. You move up a stage when 3 of your last 5 full rounds beat the target.

- **Finds your #1 shot leak** from the rounds you log: penalties, 3-putts, extra chips, bunkers, blow-up holes and, from stage 2, missed greens.
- **Builds a weekly plan that fits the time you have.** It never plans more minutes than you said you have. A "busy week" button drops it to 3 × 10 minutes at home, and missed sessions don't pile up.
- **Every session follows the same format:** a warm-up, one drill, a measure (for example, 7 out of 10) and a one-line log.
- **Swing videos and photos:** slow motion, frame-by-frame, side-by-side comparison, and an **AI coach review** (Claude) that gives one fault, one fix and one drill.
- **Unofficial handicap**, worked out the way Golf Australia's system does (World Handicap System, as changed on 02/10/2025): lowest 8 of your last 20 score differentials, net double bogey, 9-hole scores paired, exceptional-score cuts, soft and hard caps, and your Daily Handicap at each course. It's unofficial: it can't apply the daily playing-conditions adjustment, and nothing is sent to Golf Australia.
- **Honour board:** your firsts (first round under 100, 90, 80 and 75; first par, birdie and eagle) and bests, with the date and course.
- **Your bag:** how far you carry each club, in metres. On the hole page, type the distance to the flag and it picks the club.
- **Left-handed aware.** Instructions use lead and trail, and directions are mirrored for left-handers.
- **Everything stays on your phone.** There's no account. To keep a copy, open Settings and tap Export backup.

The look is a pocket yardage book: cream paper, ink, a green cover, and pencil marks on the scorecard (a circle for a birdie, a square for a bogey).

## Using it on your phone
1. Open the app's web address in Safari (iPhone) or Chrome (Android).
2. Tap Share, then **Add to Home Screen**. It then opens like a normal app and works offline (except AI reviews).
3. For AI swing reviews, add your Anthropic API key in Settings. Set a monthly spend limit in the Anthropic Console. Each review costs about 5–10 US cents, and each Deep analysis about 50–70.

## For developers
```bash
npm install
npm run dev        # local dev server
npm test           # unit tests (stages, leak engine, planner, handicap, honour board, bag, backup)
npm run build      # production build into dist/
npx vite preview --port 4173 &  npm run e2e   # phone-size end-to-end smoke test (AI faked)
```

Code map:
- `src/domain/`: golf logic with no UI: `stages.ts`, `focus.ts` (leak engine), `planner.ts`, `drills.ts`, `handedness.ts`, `stats.ts`, `handicap.ts` (the handicap rules), `handicapData.ts`, `handicapText.ts`, `honours.ts` (honour board), `bag.ts`, `marks.ts` (scorecard marks)
- `src/db/`: on-phone storage (IndexedDB via Dexie), backup, actions
- `src/ai/`: frame extraction and the Claude swing-review call
- `src/screens/`: the app screens
- `src/components/`: shared pieces, including the scorecard, hole sketch, honour board and drawn icons
- `docs/superpowers/specs/`: the designs

The app was first called Golf Improver. The database name and the backup file's `app` tag keep that name (`golf-improver`), so data on a phone and older backup files carry over.

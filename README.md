# Golf Improver

A phone app that takes you from shooting 100+ down the stages: **break 100 → break 90 → break 80 → break 75**. You move up when 3 of your last 5 full rounds beat the target.

- **Finds your #1 shot leak** from the rounds you log: penalties, 3-putts, extra chips, bunkers, blow-up holes and, from stage 2, missed greens.
- **Builds a weekly plan that fits the time you have.** It never plans more minutes than you said you have. A "busy week" button drops it to 3 × 10 minutes at home, and missed sessions don't pile up.
- **Every session follows the same format:** a warm-up, one drill, a measure (for example, 7 out of 10) and a one-line log.
- **Swing videos and photos:** slow motion, frame-by-frame, side-by-side comparison, and an **AI coach review** (Claude) that gives one fault, one fix and one drill.
- **Left-handed aware.** Instructions use lead and trail, and directions are mirrored for left-handers.
- **Everything stays on your phone.** There's no account; use Settings → Export backup to keep a copy.

## Using it on your phone
1. Open the app's web address in Safari (iPhone) or Chrome (Android).
2. Share → **Add to Home Screen**. It then opens like a normal app and works offline (except AI reviews).
3. For AI swing reviews, add your Anthropic API key in Settings. Set a monthly spend limit in the Anthropic Console. Each review costs about 5–10 US cents.

## For developers
```bash
npm install
npm run dev        # local dev server
npm test           # unit tests (stages, leak engine, planner, handedness, AI request)
npm run build      # production build into dist/
npx vite preview --port 4173 &  npm run e2e   # phone-size end-to-end smoke test (AI faked)
```

Code map:
- `src/domain/`: golf logic with no UI: `stages.ts`, `focus.ts` (leak engine), `planner.ts`, `drills.ts`, `handedness.ts`, `stats.ts`
- `src/db/`: on-phone storage (IndexedDB via Dexie), backup, actions
- `src/ai/`: frame extraction and the Claude swing-review call
- `src/screens/`: the app screens
- `docs/superpowers/specs/`: the design

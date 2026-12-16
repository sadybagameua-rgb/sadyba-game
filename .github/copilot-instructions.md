# Project instructions

- Keep game rules and state transitions in `core` and selectors; implement presentation through `theme.css` tokens and reusable `src/ui/components`.
- After each code change, run tests for changed files and affected neighboring screens. For map, layout, startup, and farming-loop changes, run `uiSkeleton`, `layoutStartup`, `mapStartup`, `catalogStartup`, `playerJourneyE2e`, `whileGrowingE2e`, `renderCropComparison`, and `RegionMapScreen` together, plus tests for changed files.
- Do not alter test thresholds or expectations, extend timeouts, skip or focus tests, or remove tests to make checks pass.
- Before reporting completion, run the deployment checks: `npm run typecheck`, `npm run lint`, `npm test`, and `npm run build`. The deployment workflow has no separate e2e command; browser e2e tests are included in `npm test`.
- Preserve landscape orientation and give phone and desktop layouts equal priority. Check 667×375, 852×393, and 1280×800.
- Keep player-facing text in Ukrainian. Do not expose internal identifiers or service codes; omit the year from player-facing dates and use `₴` for currency.
- Do not add pause, achievements, or politics features. Preserve lazy-loaded chunks and their recovery behavior.

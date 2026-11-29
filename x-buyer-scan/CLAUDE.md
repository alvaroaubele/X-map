# x-buyer-scan

Side project: a business-development buyer scan for a proprietary pharmacology dataset, run from this
repository only because the signed-in X session is already set up here. It is not part of the X-map pipeline.

- Never merge. Work on the session's branch, commit and push there; a pull request may stay open as a draft
  for review, but it is never merged into `main`, whatever checks pass (operator's instruction, 2026-11-29).
  This overrides the root `CLAUDE.md` merge rule for everything under `x-buyer-scan/`.
- No X API. The operator's decision (2026-11-29): X is read through the operator's own signed-in browser
  session, the way a person types a search and scrolls. `tools/search.mjs` opens `x.com/home` (session check)
  and `x.com/search?q=…&f=live` only, under the same conduct as `bin/xmap capture`: stock headed Chromium, the
  `X_AUTH_TOKEN` cookie only in the browser's cookie jar, reading-pace scrolling, a hard stop on any challenge,
  rate limit or login wall (exit 4; ends browsing for the session), nothing posted, liked, followed or messaged.
- Every post a search reads counts against the repository-wide daily read budget (`xmap.json`,
  `bin/xmap budget` counts `x-buyer-scan/raw/search/` with the account runs). Searches run one at a time,
  never alongside an account capture.
- The spec's API filters are written as website operators: `min_faves:10`, `since:2026-01-01`, `filter:links`,
  `-filter:replies`, `-filter:retweets`, `lang:en` (suffix in `tools/run_queries.sh`). Results are read on the
  Latest tab, newest first, up to 300 per query.
- Likes, author bios and affiliation labels come from the `SearchTimeline` responses the search page itself
  requested (stored passively under `raw/search/<run>/net/`; no other operation is stored).
  `tools/collect.mjs` flattens them into `work/posts.jsonl` and `work/coverage.json`.
- `raw/`, `logs/` and `work/` stay out of git (`.gitignore`); `leads.csv` and `report.md` are the committed
  deliverables. Roles are confirmed from an opened source (X bio, company page, web search result) before a
  person enters `leads.csv`.

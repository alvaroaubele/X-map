# x-buyer-scan

Side project: a business-development buyer scan for a proprietary pharmacology dataset, run from this
repository only because the X access is already set up here. It is not part of the X-map pipeline.

- Never merge. Work on the session's branch, commit and push there; a pull request may stay open as a draft
  for review, but it is never merged into `main`, whatever checks pass (operator's instruction, 2026-11-29).
  This overrides the root `CLAUDE.md` merge rule for everything under `x-buyer-scan/`.
- X access is the X API v2 with an app bearer token (`X_BEARER_TOKEN`, GET only). The X-map capture
  session (`X_AUTH_TOKEN`, `X_CT0`, `bin/xmap capture`) is a signed-in browser session and is not used here.
- `raw/` and `logs/` hold API responses and the call log and stay out of git (`.gitignore`); `leads.csv` and
  `report.md` are the committed deliverables.

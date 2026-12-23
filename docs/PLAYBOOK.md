# New-account playbook

How to take one new handle from nothing to a merged map at the lowest read and token cost, distilled from
run 1 (@astridwilde, 2026-11-27). This file is the procedure; [LESSONS.md](LESSONS.md) holds the evidence
behind each step (cited by its id, e.g. A6) and [prompts/lead.md](../prompts/lead.md) is the launch prompt
that executes it. When a run changes a step, update this file and add the evidence to LESSONS.md.

## 1. What run 1 cost, and what it should have cost

| | Run 1 actual | With this playbook |
|---|---|---|
| Signed-in capture runs | 5 (plus 1 logged-out) | 1 |
| Posts read against the session limit | 6,798 for 3,183 unique posts (2.14 reads per post) | ~3,183 (1.0) |
| Capture outcome | `blocked:rate_limited` on the last run, capturing over for the day | window read within budget |
| Relevance rule | arrived after capture, changed twice | answered at the gate |
| Mapper rounds | 5, at 250k–700k tokens each (E2) | fewer: most rework came from the rule changes (C1) and the map errors in D |
| Verifier rounds / findings | 3 / 16, 14, 13 | target: one round to `no findings` |

The overspend had three causes, each now closed by a step below: a shallow window widened twice (each
widening re-reads from the newest post, A6), a run killed by the harness's 2-hour limit (A7), and a
`DependencyError` misread as the end of the timeline (A5).

## 2. Planning numbers (one observation each; refine them as runs accumulate)

| Quantity | Run 1 value | Source |
|---|---|---|
| Session limit | not measured on timelines: run 1's block was a false alarm (J6). A real 429 followed heavy single-post page loads on 2026-12-04. Cap kept at 6,000 for scheduled runs | `xmap.json`, run `20261127T122804Z` |
| Budget clock | rolling 24 h, each signed-in run counted from its start time (`run_id`), all accounts together | `tools/xmap/lib/budget.mjs` |
| Read speed | ~48 posts/min (508 in 10.6 min; 3,183 in 65.7 min) | `run.json` `started_at`/`ended_at` |
| Read speed, second account | ~44 posts/min (2,914 in 65.7 min, @abudbakri) | `run.json` of `20261222T202558Z` |
| Posts per scroll step | ~2.9 (3,183 posts / 1,101 steps) | `run.json` surfaces |
| Own-post density | 3,183 posts in 3.37 years, rising from 338 (2023 H2) to 1,397 (2026) | `stats.json` `by_month` |
| Own posts vs. profile `posts_count` | 943 per year captured vs. 42,007 lifetime over 17.4 years (2,414 per year); the lifetime count includes reposts and replies | `profile.json` |
| Triage keep rate | 1,323 kept of 3,183 (41.6%) | `validate` `triage.current` |
| Per-post triage judgments | 2,103 of 3,183 posts (66%) needed an override; first-pass rules decided the rest | `triage_overrides.jsonl` |

Sizing a window before any read: take the profile's `posts_count` per year of account age as an upper
bound on posts-tab reads per year (run 1: actual was 0.39 of it), weight toward recent years, and compare
with `bin/xmap budget`. Runtime is reads / 48 minutes; anything above ~2,900 reads (an hour) goes through
`bin/xmap start`.

## 3. Before the first read

1. `test -n "$X_AUTH_TOKEN" && echo session-token-present`. Without it, follow [SETUP.md](SETUP.md); a
   logged-out run returns ~5 posts before the sign-in wall (run `20261127T100213Z`) and is not worth a run.
2. `bin/xmap budget`. If `remaining` is below the window's estimate, wait: one full run, never a shallow run
   followed by a deeper one (A6, F2).
3. Review gate (`prompts/lead.md` `<review_gate>`), all four questions in one message, answers written to
   `accounts/<handle>/account.json` in the operator's words with `gate.confirmed` set. Capture refuses to
   start without it. Recommended first answers, from run 1:
   - Window: the final start date now. Widening later re-reads everything.
   - Surfaces: `posts`. Add `replies` or `reposts` only if the amplification answer needs them, and say
     that their first signed-in use is also an extractor test (section 11).
   - Relevance: run 1's rule and endorsement clause (`accounts/astridwilde/account.json`) as the default
     wording: skip posts with no substantive content; keep a short quote that only endorses or rejects a
     quoted post carrying a forecast, claim or position, and attribute the claim to the quoted author.
   - Amplification: state that signed-in `posts` shows amplification through quotes only (A4).

## 4. Capture

1. `bin/xmap start <handle>`, then `bin/xmap status` every few minutes. Never a harness background task:
   the harness kills it at 2 hours (A7).
2. On exit, act on the code before anything else:

| Exit | Meaning | Action |
|---|---|---|
| 0 | finished | commit and push the raw run at once (E3) |
| 1 | `error` (e.g. navigation timeout) | retry once, only if `bin/xmap budget` has room for the whole window |
| 2 + `gate_missing` | gate not answered | back to section 3 |
| 3 / 4 | `auth_failed` / `blocked` | no more captures this session; report `run.json`, continue browser-free work |
| 5 | `read_budget` | wait until the oldest counted run is 24 h old |

3. Commit the raw run, then `bin/xmap normalize`, `stats`, `validate <handle>`.

## 5. Data acceptance

The data is ready for a map only when every `data.*`, `run.*` and `xcheck.*` line is `ok`. Validate once
passed misread data (A2), so `xcheck.*` now compares the page against the API responses of the same run.

| Failing check | Action |
|---|---|
| `run.latest_ok` | report how far the run read; the operator chooses a later full re-read or a window ending where it stopped |
| `xcheck.*` | extractor or capture defect: save a fixture under `tests/fixtures/`, fix `tools/xmap/`, extend `npm test`, `normalize` again. Never edit rows by hand. |
| `account.gate` | gate missing or unconfirmed |

## 6. Triage

1. `bin/xmap triage <handle>` applies the first-pass rules. Short quotes (6 or fewer own words) of a post
   with text always go to review; phrase lists miss endorsements (C2).
2. Every per-post judgment goes into `triage_overrides.jsonl` in the repo, so `triage` rebuilds
   `triage.jsonl` byte-identical (C3). Budget for roughly two thirds of posts needing a judgment.
3. When the rule is about a topic, have the mapper read the automatic keeps too: the first pass keeps by
   structure (length, cashtags), not by subject (J4).
4. A rule change after triage costs a full re-triage, re-map and verifier round; tell the operator once,
   then do it.

## 7. Map and verify

1. One `account-mapper` per account. Its rules already include LESSONS section D: date claims from the
   stating post (a quoted post keeps its own, possibly pre-window, date); attribute quoted claims to the
   quoted author; a reversal needs both posts on the same subject; holdings only from a disclosed book or
   explicit trade; counts from a command, re-run after every triage change; Coverage from the current
   validate output; interpretive words labelled or counted.
2. A new `map-verifier` for every round, with `seed: <round>`; it samples triage decisions with
   `bin/xmap triage-sample` and checks inline quotes.
3. Send findings to the same mapper by message; it keeps the corpus in context (E1). Have the verifier write
   the cited posts it read to the scratchpad and pass the path (E5).
4. Done when `bin/xmap validate <handle> --require-map` prints `pending=0` and the latest verifier round
   returns `no findings` or every remaining finding has a recorded decision.

## 8. Finish

1. Raw runs: already committed one per run.
2. One account commit: `account.json`, `posts.jsonl`, `profile.json`, `stats.json`, triage files, `map.md`.
3. Push to the session branch, open the PR against `main`, and merge it into `main` once `npm test` and
   validate pass. Standing instruction from the operator: no need to ask before merging.
4. Add what the run taught to LESSONS.md under a new run heading, and update this playbook's steps and
   numbers.

## 9. Keep the account current

Once an account's map is merged, two scheduled jobs keep it current (operator's choice, 2026-12-02; LESSONS I1–I4):

| Job | When | Does | Merges when |
|---|---|---|---|
| Daily data refresh, [prompts/daily.md](../prompts/daily.md) | 08:00 Europe/Berlin | `bin/xmap capture <handle> --incremental`, raw run committed at once, normalize, stats, triage of the new posts | `npm test` and `validate <handle> --data` pass |
| Weekly map refresh, [prompts/weekly-map.md](../prompts/weekly-map.md) | Mondays 09:00 Europe/Berlin | account-mapper folds the week's kept posts into `map.md`, new map-verifier per round | `npm test` and `validate <handle> --require-map` pass, findings resolved |

- `--incremental` reads back to one day before the end of the stretch the stored runs read without a hole
  (`bin/xmap coverage <handle>`). A day of @astridwilde (about 8 posts a day in late 2026) costs roughly 15–25
  reads, against 200 for the old fixed probe. First live run (`20261202T104739Z`, 5.2 days after the last
  stored run): 52 reads for 41 new posts in 61 s, `posts:reached_since`, `data.contiguous` ok (PR #10).
- If a run stops early (read budget, block), `data.contiguous` fails and the next incremental run re-reads from
  where the hole starts. A backlog larger than one run's budget never closes this way: after two days of
  `data.contiguous` failing, the operator decides.
- Between weekly refreshes the map lags the data; `validate --data` reports it as `map.lag`, and the map's
  Coverage section states the window it was written against.

### Filling an older hole in batches

For history the tabs do not reach (J7), on an account with `capture.search_confirmed`:
[prompts/replies-backfill.md](../prompts/replies-backfill.md). One batch a day, after the daily refresh:
`bin/xmap gaps <handle> replies <window start>` gives the range, `capture --search A..B --replies-only --max 2000`
reads it newest first, and `capture.replies_since` moves back as the hole closes.

## 10. Optional: derived analyses

Run 1 added a trade ledger and an IBKR price backtest after the map (PR #6,
`accounts/astridwilde/backtest/`). Reuse the pattern for any analysis built on the posts:

- A deterministic script that rebuilds the output from `posts.jsonl` (`build_ledger.py`), and a separate
  check (`verify.py`) that every cited id exists, every date matches the post id, and every quote is
  verbatim. `validate` does not cover these files.
- External data (prices) stored in the repo next to the script, so the output reproduces offline; confirm
  determinism by running twice and comparing hashes.
- State how much is modelled: run 1 had no full book before 2024-09-30 and 11–59% of each book undisclosed,
  and 70 of 92 claimed returns were uncheckable (`backtest.json` `claims_check`).

## 11. Untested paths: check these on first use

| Path | Status after run 1 | First-use check |
|---|---|---|
| `replies` surface signed-in | first run 2026-12-23 (abudbakri), xcheck ok; long reads fail at random on X server errors (J7) | a full window read of the replies tab without a server error |
| `reposts` surface signed-in | never run; capture opens `x.com/<handle>/reposts` | confirm X serves a reposts timeline at that URL before relying on it [verify]; if not, reposts may only appear on the `with_replies` surface |
| `DependencyError` recovery (Retry / scroll-back, max 3) | met one live error (`20261222T202558Z`): the short scroll-back did not make the page ask again. Now up to three tries, each longer (J1) | in the `bin/xmap start` log, `timeline error (DependencyError)` followed by growing `posts=`; if it still fails the stop is `server_error` |
| Resume a window without re-reading from the top | not built for older history; newer posts are read with `--incremental` | none; a wider window (earlier start) is still a full re-read |
| Budget of 6,000 | set from a false alarm at ~6,800 (J6); X ended the session after about 21,000 in 24 hours (J11) | lower it in `xmap.json` if a run is blocked below it |

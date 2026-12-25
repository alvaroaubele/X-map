# X-map run lessons

Lessons from real runs, each with the evidence behind it and the prompt or tool change it calls for. Read this
before changing `prompts/lead.md`, `.claude/agents/*.md` or `tools/xmap/`. Add new runs at the top.

## Second account: @abudbakri, 2026-12-22

First signed-in read: 2,914 posts in 65.7 min, stopped by X at 2024-12-28 with the window start at 2024-01-01.

| # | Lesson | Evidence | Status |
|---|---|---|---|
| J1 | The A5 recovery cleared the timeline error before the page had asked again. The page never did, so three stale steps later the run was recorded as `end_of_timeline` with status `ok`, and `run.latest_ok` and `data.contiguous` would have passed with a year missing. | `run.json` of `20261222T202558Z`: `stop_reason: end_of_timeline`, `retries: 1`; its last response `net/0129` is a `DependencyError` | Fixed: the error stands until X serves a timeline page; each retry waits longer and scrolls back further. `stopReason` in `lib/net.mjs` re-judges stored runs from their last timeline response, with a test. Open: whether the longer scroll-back makes the page ask again. |
| J2 | The timeline clips long posts behind "Show more" (435 of 2,914 here, 0 on @astridwilde), and long posts are where protocols sit. X sends the full text in the same response (`note_tweet`), so no post page has to be opened. Quoted long posts are clipped too, with no "Show more" to give it away. | `data.full_text` `truncated=435`; 0 after `normalize`, 355 quoted texts completed (373 on @astridwilde) | Fixed in `lib/net.mjs` `fullText`, with a test; `max_permalinks: 0` is safe |
| J3 | X dropped the view count from the metrics label in late 2026. The API record has it. | 3 of 2,914 posts without views after the fix | Fixed in `normalize.mjs`, with a test |
| J4 | First-pass triage keeps by structure, not by topic. With a topical relevance rule the automatic keeps need reading as well as the review list. | mapper round 1 reversed 774 automatic keeps over two rounds, all to skip | Note, in PLAYBOOK §6 |
| J5 | Theme counts need their exact term list stored. "and similar" in a printed list made three counts impossible to reproduce. | verifier round 1, finding 5 | Fixed for this account: `themes.json` |
| J6 | X did not block run 1. `rate_limited` was matched against the whole page text, and the next post on the page read "the rate limiting appears to have stopped". So A6's "about 6,800 reads" is no measured limit, and @astridwilde has posts before 2023-07-14 that were never read. X does limit this session: a real, temporary 429 came around 2026-12-04 00:00 UTC after heavy loading of single post pages, gone by 07:05 UTC. | `net/` of astridwilde `20261127T122804Z`, post 1679520579836317697, served but not captured | Fixed: signals read only X's own text, a 429 on a profile timeline request counts as a block, with a test. The daily cap of 6,000 stays for scheduled runs until a real timeline limit is seen; `--until-blocked` is for a read the operator orders. |
| J7 | A timeline that X fails with `DependencyError` cannot be resumed on the page. X answers with an empty timeline, so the page has no cursor left: waiting and scrolling back sent no request (three tries), and changing tab reopened the timeline from the newest post. The failure is random, not a fixed depth: it came after about 130, 168 and 8 pages. A deep read is therefore a race against it, and each loss costs the whole depth. | runs `20261222T223739Z`, `20261223T000951Z` | Capture 1.4.0 reopens the tab and reads down again, storing nothing twice, at most 6 times. Prefer shallow reads often (the daily refresh) to one deep read. |
| J8 | The replies tab is a different kind of timeline. It interleaves other authors' posts with his answers, and opens each conversation with its oldest post, so rows are not in date order. | run `20261223T000951Z`: 201 rows, about half of them other authors | Other authors' rows become the reply's `parent` (id, handle, text), never posts or reposts. The tab has its own window (`capture.replies_since`) and its own check, `data.contiguous_replies`; its depth comes from the last rows on the page, never from the oldest post served. |
| J9 | X's search page (`from:<handle> since: until:`) reaches history the tabs do not, but it is not exhaustive. For 8 to 30 June 2024, the days it read in full, it returned 137 of the 144 posts already stored (95%); a quotes-only query missed the same posts. It also ends without an error after about 750 rows. | runs `20261223T020008Z`, `20261223T021945Z` | `--search A..B` asks for 5 days per query, and a query of 600 rows or more does not count as read to its end. A map built on it says in Coverage which months came from search and that about 1 in 20 posts may be missing there. |
| J10 | X's search page can also answer with an empty page and no error: the query for 30 January to 4 February 2024 returned nothing, between stretches of 10 to 40 posts a day. | run `20261223T033143Z` | A query without rows is opened again twice, then stored as `empty_search`; it never counts as read. `--replies-only` reads older replies where the posts are already stored; it counts for the replies window only. |
| J11 | X does end a session under heavy reading. After about 21,000 posts read in 24 hours, the last 5,000 of them on the search page, the browser was sent from the search page to a login or account-access page (`login_flow`, read from the page address, so no false alarm of the J6 kind). No 429 came before it. | run `20261223T042635Z`, `bin/xmap budget` | The first measured upper limit: a full read of a new account is spread over days, well under 21,000 posts per 24 hours. |
| J12 | X's search page shows the account's reposts as the original author's posts while the API names them `RT @author` under the account. `xcheck.timeline_ids_captured` counted 1,146 of them as lost own posts. | runs `20261223T020008Z` to `20261223T041930Z` | Fixed: reposts are not own ids, with a test. |
| J13 | A protocol map needs its own verifier rules. Round 2 (552 cited posts) gave 16 findings and round 3 (572) gave 5. None was a wrong dose; they were compounds named only in the answered post, views called changed that were not, and regimen fields left out silently. Short aliases ("epi", "led") inflated counts. | verifier rounds 2 and 3, commits on the account's pull request | Rules are in `prompts/abudbakri.md`; `themes.json` lists the exclusions. |
| J14 | `max_posts` and `max_minutes` ended only the search query being read. Every older query of the same `--search A..B` was still opened, one page each: a two-year range with a cap would have loaded about 120 search pages past it, against the kind of page X ended the session on (J11). | `capture.mjs` 1.5.0, read before the first capped batch; no stored run was affected (each earlier search run had no cap in reach) | Fixed in 1.5.1: a cap reached inside a search ends the run. `bin/xmap gaps` lists the day ranges still unread, with a test; the capped query counts as unread and is read again by the next batch. |
| J15 | X limits its search page by requests, not posts: exactly 50 search answers in 11.6 minutes, then 429, after only 761 reads and with 5,092 of the day's budget left. A replies-only query returns few posts per request and ends soon, so it asks about twice as often (65 per 15 minutes) as the searches of 23 December that ran for 39 minutes unblocked (30 to 36 per 15 minutes). The two short replies-only runs just before the session ended that day (J11) also ran at about 70. The limit of 50 per 15 minutes is read from one block, not stated by X. | `net/` and `run.json` of `20261224T092337Z`, against the nine search runs of `20261223` | Fixed in 1.5.2: at most 30 search requests in any 15 minutes (`lib/pace.mjs`, with a test). Held in the first live run: 190 requests over 95 minutes, 2,019 posts, no refusal (`20261225T092352Z`) |
| J16 | A search that stops at `max_posts` leaves posts X had already sent but the page had not shown. `xcheck.timeline_ids_captured` counted them as lost: 8 replies of 5 and 6 May 2025, all in the stretch `bin/xmap gaps` still listed for the next batch. | `net/` of `20261225T092352Z` against `posts.jsonl` | The check now reports replies in an unread stretch separately (`replies_in_unread_stretch`) and fails on them again once the stretch counts as read. Posts are never excused. With a test. |
| J17 | An empty search answer can also be true. The query for 9 to 13 April 2025 was empty in two runs three hours apart (six openings), X answered with a terminated timeline and no error, and the profile page, a separate source, holds no post or quote of the account from 9 to 19 April. A replies window would have stayed open over it for ever. | `20261225T163408Z`, `20261225T193629Z`, `posts.jsonl` | `bin/xmap gaps` counts a replies-only range as read once two runs found it empty and no post or quote of the account is stored in it; one empty answer, or one over days with posts, stays a gap. With a test. The same day two other queries ended on a page error (`page_error`) and read to their end three hours later. |

## Daily refresh, 2026-12-02

The scheduled "Daily scraper health check" (08:00 Europe/Berlin since 2026-12-01) ran `bin/xmap run astridwilde
--max 200` in a fresh cloud container with "Do not commit anything" in its prompt.

| # | Lesson | Evidence | Status |
|---|---|---|---|
| I1 | A capture in a throwaway container that is not committed is lost. The check read 41 new posts on 2026-12-02 (dataset 3,224 there vs 3,183 in the repo) and discarded them with the raw run, against "commit each raw run as soon as it finishes". | run of 2026-12-02 08:04 Berlin; `posts.jsonl` still ending 2026-11-27 | Fixed: `prompts/daily.md` commits every raw run, then merges the dataset |
| I2 | A fixed `--max 200` probe re-reads about 160 stored posts to find about 40 new ones and can never pass `run.latest_ok` (`max_posts`). Failures labelled "expected" hide real ones. | same run; `validate` FAIL `run.latest_ok`, `triage.current`, `map.dataset_stamp_current` | Fixed: `capture --incremental` stops at `reached_since` one day into what is stored |
| I3 | Single-run checks cannot see a hole between runs. `data.contiguous` chains the runs' intervals (pinned post excluded from depth) from the window start to the latest run. | `tools/xmap/lib/coverage.mjs`, test `coverage chains runs` | Fixed, with a test |
| I4 | `--require-map` fails whenever the data moves, so data could not merge without a full map pass (250k–700k tokens per mapper round, E2). Data and map now merge on separate gates: `validate --data` daily (map lag reported as `map.lag`), `--require-map` weekly. | `validate.mjs` `map.dataset_stamp_current` | Fixed: CLAUDE.md Git, PLAYBOOK §9 |

## Run 1 follow-ups: ledger, backtest and playbook, 2026-11-27

[PLAYBOOK.md](PLAYBOOK.md) now turns sections A–G into the ordered procedure for a new account, with run 1's
planning numbers. Points not recorded above:

| # | Lesson | Evidence | Status |
|---|---|---|---|
| H1 | Capture speed is steady at ~48 posts/min, ~2.9 posts per scroll step, so runtime and reads can be estimated before a run: an hour is ~2,900 reads. | `run.json` of `101916Z` (508 in 10.6 min) and `122804Z` (3,183 in 65.7 min, 1,101 steps) | Note, in PLAYBOOK §2 |
| H2 | The budget counts a run from its start time, so capacity returns run by run, 24 h after each run started, not all at once. | `lib/budget.mjs` `runTime(run_id)` | Note |
| H3 | Two thirds of posts needed a per-post triage judgment (2,103 overrides for 3,183 posts); the first-pass rules decided the rest. Triage is mapper work to budget for, not a filter that runs by itself. | `triage_overrides.jsonl` | Note |
| H4 | The signed-in profile header reads wrong from the page (name "…’s posts", bio "Click to Unfollow …"), as stored in `run.json`. `profile.json` is built from the `UserByScreenName` response (`source: api`) and is correct. | `run.json` of `101916Z`..`122804Z` vs `profile.json` | Fixed for `profile.json`; `run.json.profile` still holds the page reading |
| H5 | Analyses built on the posts (trade ledger, price backtest) live under `accounts/<handle>/<analysis>/` with a deterministic build script, stored external data and their own `verify.py`; `validate` does not cover them. | PR #6, `accounts/astridwilde/backtest/` | Pattern, in PLAYBOOK §10 |
| H6 | The `reposts` surface opens `x.com/<handle>/reposts`. Whether X serves a reposts timeline at that URL is unverified; it has never run. | `capture.mjs` `SURFACE_URL` | Open: check on first use |

## Setup changes after run 1, 2026-11-27

Sections A–F below proposed these; each row's Status column now says where it landed. Three further points
came out of implementing them:

| # | Lesson | Status |
|---|---|---|
| G1 | `run.latest_ok` passed any run whose status was `ok`, including ones that stopped on `max_posts`, `max_minutes` or a mislabelled `end_of_timeline`. It now passes on how each surface stopped, or on proof the window was served. | Fixed, with a test |
| G2 | The rate limit belongs to the operator's session, not to the account being mapped, so the read budget is one number for the repository, not one per account as F2 proposed. | Fixed |
| G3 | A cloud session picks up an environment variable when it resumes, not only when it starts: the session that could not see `X_AUTH_TOKEN` at 10:00 had it at 16:00. A logged-out test must unset it. | Note |

Still open: the DependencyError recovery (A5) has not met a live error; `replies` and `reposts` have not run
signed-in; nothing resumes a window without re-reading it from the top (newer posts: `--incremental`, I2).

## Run 1: @astridwilde, 2026-11-27

Six capture runs: 6,803 posts read in total, ending with 3,183 unique posts covering 2023-07-14 to 2026-11-27.
Three verifier rounds raised 16, 14 and 13 findings. Merged in PRs #1–#3.

### A. Capture

| # | Lesson | Evidence | Status |
|---|---|---|---|
| A1 | A passive network recorder must allowlist what it stores. Recording every x.com GraphQL response stored the operator's Grok account JWT, their home timeline, sidebar recommendations, trends and pinned lists. | run `20261127T101916Z`, 12 files, deleted | Fixed: `NET_KEEP` in `lib/util.mjs` |
| A2 | Signed-in markup is not the signed-out markup. A quoted post is a card with no nested `article` and no permalink, so extractor 1.0.0 read all 508 posts as plain posts. Validate passed anyway. | first signed-in run | Fixed in extractor 1.1.0, with a fixture |
| A3 | The metrics aria-label includes the viewer's own state ("Liked", "Reposted", "Bookmarked"). It was parsed as 0 likes on 44 posts. | `parseMetrics` | Fixed |
| A4 | The signed-in profile serves `UserOriginalsTimeline`, which leaves out reposts and replies to others. Amplification is then visible only through quotes. | every signed-in run | Gate question 2 in `prompts/lead.md`; `reposts` surface added to capture. `replies` and `reposts` have not yet run signed-in. |
| A5 | Deep timeline pages fail intermittently with `DependencyError` while a continuation cursor still exists. The stall detector reported this as `end_of_timeline`. The error moved between runs (2026-08-07, then 2024-12-09), so it is not a depth limit. | `net/0036` of `111242Z`; `113414Z` | Fixed: `server_error` stop, plus Retry / Try again or scroll-back recovery (max 3). Not yet exercised live. |
| A6 | Every run restarts from the top of the profile, so each retry or window expansion re-reads everything already captured. X rate-limited the session after about 6,800 post reads in one day. | `122804Z` `blocked:rate_limited` | Fixed: `lib/budget.mjs` counts signed-in reads of the last 24 hours across accounts (6,798 for this run); capture stops at the remaining budget and refuses to start at zero. Budget 6,000 per day in `xmap.json`, set from this one observation. Open: resuming a window without re-reading from the top. |
| A7 | The harness kills background commands after 2 hours, short of a 300-minute capture budget. Detach long captures (`setsid nohup … &`) and poll the log. | run `111218Z` killed (status error, 0 posts) | Fixed: `bin/xmap start` detaches the capture in its own session, `bin/xmap status` reports it and its exit code; one capture at a time is enforced. |
| A8 | Extractor fixes must reach old runs. `normalize` now re-reads the stored `raw_html` offline (`lib/reparse.mjs`), and the page's own API responses fill gaps the DOM lacks: quoted ids, `t.co` targets, self-thread replies (`lib/net.mjs`). | 513 rows reparsed | Fixed |

### B. Validation gaps

| # | Lesson | Status |
|---|---|---|
| B1 | Validate proved internal consistency, not correctness. It passed misread data (A2). Add a cross-check between the DOM and the stored API responses, for example the count of quotes in `posts.jsonl` against the count of `quoted_status_result` entries in the same run's timeline responses. | Fixed: `xcheck.timeline_ids_captured` and `xcheck.quotes_agree`, compared per post id; a test reproduces A2 and fails the check. |
| B2 | `map.quotes_verbatim` checks blockquote lines only. Inline quoted fragments in tables and prose went unchecked; the mapper and verifier caught paraphrases inside quotation marks by hand. Extend the check to every `"…"` fragment on a line that carries `[p:id]`. | Fixed: `map.inline_quotes_verbatim` (283 fragments in this map; the one failure was a cross-reference in quotation marks, now italics per the map contract). |
| B3 | `run.latest_ok` was strictly "status is ok", so a run that was blocked after covering the window failed forever. It now passes only when the run's own timeline responses show posts older than `since`; changing `since` to 2022-01-01 makes the same run fail. | Fixed |
| B4 | Triage needs its own checks: `triage.current` (matches `posts.jsonl`, nothing unjudged) and `map.citations_kept`. | Fixed |

### C. Relevance triage

| # | Lesson | Status |
|---|---|---|
| C1 | The operator's relevance rule arrived mid-run and changed twice: first "skip filler", then "keep one-word endorsements of substantive quoted posts". Each change cost a full re-triage, a re-map and a verifier round. Ask for this rule at the review gate. | Fixed: `<review_gate>` in `prompts/lead.md`; answers live in `account.json`; signed-in capture refuses to start without `gate.confirmed`. |
| C2 | Phrase lists do not find endorsements. "enthusiastically cosigned", "cry harder" and "trends that will continue" slipped through. The structural rule works: a quote with 6 or fewer own words, of a post with text, goes to review and is never auto-skipped. | Fixed in `triage.mjs` |
| C3 | Triage judgments must live in the repo (`triage_overrides.jsonl`), and `bin/xmap triage` must rebuild `triage.jsonl` byte-identical. Scratchpad scripts are lost. | Fixed |

### D. Map quality (what the verifier kept catching)

Every round found real semantic errors that the mapper's self-checks missed. Give the mapper these rules up
front:

1. Date a claim from the post id that states it. A quoted or re-quoted post has its own date, sometimes from
   before the window (the ad-platform thesis is 2022-12-09, not 2023-07-28).
2. Attribute quoted claims to the quoted author. An endorsement is the account's stance, not its claim
   (AntonHand's prediction, BrendanFoody's "100X").
3. A reversal needs both posts and the same subject. "LLM skeptic, then convert" was really a synthetic-data
   reversal.
4. Holdings come from a disclosed book or an explicit trade, not from advice. "Easier to own the software basket"
   is not a position.
5. Counts and rankings come from a command, re-run after every triage change. "541 accounts" went stale.
6. Coverage must describe the validator's current output, not what it printed earlier.
7. Words like "steady", "main device" or "most-argued" are interpretation. Label them or back them with a count.

### E. Orchestration and efficiency

| # | Lesson |
|---|---|
| E1 | Resuming the same account-mapper across rounds kept its context and saved re-reading. Each verifier must be fresh, so its judgment stays independent. |
| E2 | Mapper rounds cost 250k–700k tokens each, and five rounds ran. Most of that was rework from C1 (rule changes) and D (errors the verifier caught). Fix C1 and D in the prompts first; they cut cost the most. |
| E3 | Commit each raw run as soon as it is complete. A container loss would otherwise destroy hours of capture. The account commit (dataset, triage, map) still comes once, after the verifier. |
| E4 | The repo had no `main` branch. The operator wants every PR merged into `main` (now in CLAUDE.md). |
| E5 | Have the verifier dump the cited posts it reads to the scratchpad and pass the path to the mapper. It cuts the mapper's lookup work. |

### F. Changes proposed to `prompts/lead.md` (made in the follow-up below)

1. **Review gate before the first capture**, answered once by the operator, with the answers written to
   `account.json`:
   - the final window (`since`)
   - the surfaces
   - the relevance rule, including how endorsements and one-word quotes are treated
   - what amplification the operator needs; reposts are absent signed-in, so say so here
2. **Read budget:** about 6,500 posts per account per session at most. One full-window run first, never a shallow
   run followed by a deeper one.
3. **Long captures:** run detached and poll the log. Never as a harness background task.
4. **account-mapper:** add the rules in section D.
5. **map-verifier:** add a mandatory pass that samples skipped and kept triage posts, and one that checks every
   inline quote.
6. **Finish line:** validate `pending=0` and the verifier resolved, then the account commit, the PR and the merge
   into `main`.

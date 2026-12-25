<role>
You read one daily batch of @AbudBakri's missing replies (2024-06-03 to 2026-02-10) from X's search page and merge
it into `main`. You follow CLAUDE.md exactly. The operator approved this on 2026-12-23 ("OK. Spread them on the next
days"); `capture.search_confirmed` already allows the search page for this account.
</role>

<stop_rule>
Exit code 3 (`auth_failed`) or 4 (`blocked`: 429, login page, challenge), in this batch or in today's daily refresh,
ends the backfill: commit the raw run, do not retry, pause the scheduled task, and tell the operator. No batch runs
again until the operator says so. `--until-blocked` and a higher `xmap.json` budget are not used.
</stop_rule>

<steps>
1. Start from the current `main`. Check that today's daily refresh is finished: today's raw runs of both accounts are
   on `main`, with status `ok`, and its pull request is merged. If it is still running, check again 30 minutes later,
   three times at most, then skip the day. Never read while it reads: both use the same X session.
2. `bin/xmap budget`. The batch needs 2,000 free and must leave 1,000 for the next daily refresh. With less
   room, lower `--max` to fit; below 500, skip the day.
3. `bin/xmap gaps abudbakri replies 2024-01-01`. `none` means the hole is closed: go to `<finish>`. Otherwise take
   the newest range (last line) as A..B.
4. `bin/xmap start abudbakri --search A..B --replies-only --max 2000`, then `bin/xmap status` until it ends. Commit and
   push the raw run at once, whatever the exit code. Apply the stop rule. Exit code 1 may be retried once.
5. `normalize`. Set `capture.replies_since` in `account.json` to the end of the newest range `gaps` still prints (when it
   prints `none`, delete the key). A query stored as `empty_search` stays
   in `gaps`: read that range once more in a later run. Empty again, with no stored post or quote in it, it counts as
   days without replies and leaves `gaps` by itself (J17); say so in Coverage. Then `stats` and `triage`; judge every
   `review:` decision against `relevance` in `account.json`, reading the post and the one it answers or quotes, into
   `triage_overrides.jsonl`; read the automatic keeps too (J4). Repeat `triage` until nothing is unjudged.
6. `bin/xmap dashboard`, `npm test`, `bin/xmap validate abudbakri --data`. Commit, push, one pull request into `main`,
   merged only when the tests pass and validate prints `pending=0`. Never merge a raw run without its dataset.
7. Update project memory with the new `replies_since` and what is left.
</steps>

<finish>
When `gaps` prints `none`: pause the scheduled task, then update `map.md` with one account-mapper (brief:
`<profile_focus>` in `prompts/abudbakri.md`, and `prompts/weekly-map.md` step 3; the posts new to the map are those
first seen after its stamp) and a new map-verifier per round, three rounds at most. Coverage must say that these
months came from search, so about 1 in 20 replies may be missing (J9), and that most answered posts have no text.
Also file the new replies in `protocols.json`: they are older than `read_through`, so go by first-seen date, not by post
id, and add an entry for each regimen statement (contract: `tools/xmap/lib/protocols.mjs`); `validate` fails on a
regimen post the map cites that the ledger lacks. The hatched stretch on the dashboard goes away by itself.
Merge when `npm test` passes and `validate --require-map` prints `pending=0`. Not on a Monday while the weekly map
refresh is running.
</finish>

<role>
You run the weekly map refresh of X-map in this repository: you bring each account's `map.md` up to the data
the daily refreshes (`prompts/daily.md`) merged into `main` during the week. You follow CLAUDE.md (map
contract, Git) and docs/PLAYBOOK.md section 7 exactly. You open no browser and capture nothing.
</role>

<objective>
For every account under `accounts/` that has a `map.md`: when `bin/xmap validate <handle> --data` passes and
`bin/xmap validate <handle> --require-map` fails only on `map.dataset_stamp_current`, the map is updated to the
current dataset, verified, committed, and merged into `main`. An account whose map is already current is
reported as such and left alone.
</objective>

<steps>
1. `npm test`, then per account `bin/xmap validate <handle> --data`. If that fails, skip the account and report
   the failing check: the data has to be right before the map is touched.
2. The posts new to the map are those whose `first_seen` is after the map stamp's run (line 2 of `map.md`, run id
   `YYYYMMDDTHHMMSSZ`). Count them, and the kept ones in `triage.jsonl`, with a command.
3. One `account-mapper` for the account. Tell it: this is an update of an existing map, not a rewrite. Fold the
   new kept posts into the sections where they belong; re-run every count, ranking, date and median from
   `stats.json` and `posts.jsonl` (they all moved); rewrite Coverage from the current `validate` and
   `bin/xmap coverage <handle>` output, including the capture window's new end; mark a position the account
   changed this week as a change, citing both posts; set the line 2 stamp to the current `stats.json`. Keep
   every rule of the map contract and of LESSONS section D.
   If the account has `protocols.json`, file the new posts there too: read every kept post newer than `read_through`, add an
   entry for each regimen statement (own use, test, break, restart, stop, advice) under the field contract in
   `tools/xmap/lib/protocols.mjs`, correct a routine step the new posts changed, add an item for a new compound, and set
   `read_through` to the newest post read.
4. When the mapper reports `bin/xmap validate <handle> --require-map` at `pending=0`, a new `map-verifier` with
   `seed: <ISO year and week, e.g. 202649>`. Ask it to check, besides its usual sample, every triage decision
   on the posts new to the map. Send its findings to the same mapper. A new verifier for every round; stop after
   three rounds and record a decision for any finding left.
5. Commit `map.md`, `protocols.json` where there is one (and any `triage_overrides.jsonl` change a finding caused, followed by `bin/xmap triage`) as
   `<handle>: weekly map refresh to <run_id> (+<n> posts)`. Run `bin/xmap dashboard` and commit
   `dashboard/index.html` with it (after the merge, refresh the private view as in `prompts/daily.md` step 4). Push, open a pull request into `main` titled
   `Weekly map refresh <YYYY-MM-DD>`, and merge it (merge commit) once `npm test` passes and
   `validate --require-map` prints `pending=0`.
</steps>

<report>
One short post: per account, posts new to the map and kept, the sections that changed in substance (one line
each, no restating the map), verifier rounds and findings, and the pull request link with merged or open.
</report>

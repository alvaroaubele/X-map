#!/usr/bin/env bash
# Run the queries of a TSV (id<TAB>query) one at a time through search.mjs, with the common suffix
# that translates the spec's API filters into X website search operators.
#   x-buyer-scan/tools/run_queries.sh x-buyer-scan/tools/queries.tsv [max_posts]
# Stops at the first exit code 3 (auth), 4 (blocked) or 5 (read budget), as capture conduct requires.
set -uo pipefail
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
tsv="${1:?tsv}"; max="${2:-300}"
SUFFIX="${SUFFIX:-lang:en -filter:retweets min_faves:10 since:2026-01-01}"
while IFS=$'\t' read -r id q; do
  [ -z "$id" ] && continue
  xvfb-run -a -s "-screen 0 1280x1400x24" node "$here/search.mjs" "$id" "$q $SUFFIX" --max "$max" --max-minutes 15
  rc=$?
  echo "$id exit=$rc"
  case $rc in 3|4|5) echo "stopping: exit $rc"; exit $rc ;; esac
  sleep $((20 + RANDOM % 25))
done < "$tsv"

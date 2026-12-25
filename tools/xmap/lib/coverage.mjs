// Which stretch of an account's own timeline the stored signed-in runs have read, and whether it has a hole.
//
// Every capture reads the posts surface newest-first, so a run covers one interval [lo, hi]: hi is the run's start (no
// newer post can have been served) and lo is how deep it got. Runs chain when each one reaches back past the start of
// the previous one. The dataset is contiguous when the chain starting at the window start reaches the latest run, and
// an incremental capture only has to read back to where the chain ends.
// The replies tab is a second timeline with its own depth, so it is chained on its own, against its own window start.
import fs from 'node:fs';
import path from 'node:path';
import { accountDir, readJson, readJsonl, snowflakeDate } from './util.mjs';
import { timelineOwnIds, stopReason } from './net.mjs';

const DAY = 864e5;
const t = id => { const d = snowflakeDate(id); return d ? d.getTime() : null; };
const iso = ms => (Number.isFinite(ms) ? new Date(ms).toISOString() : null);
const day = ms => new Date(ms).toISOString().slice(0, 10);

// The window start the operator chose: capture.since, or capture.since_days counted back from the given run's date.
// capture.replies_since replaces it for the replies tab, when that window starts later than the posts window.
export function windowStart(acct, runId, surface = 'posts') {
  const cap = (acct && acct.capture) || {};
  if (surface === 'replies' && cap.replies_since) return cap.replies_since;
  if (cap.since) return cap.since;
  if (runId && cap.since_days != null) return day(Date.parse(runId.replace(/^(\d{4})(\d\d)(\d\d)T.*/, '$1-$2-$3')) - cap.since_days * DAY);
  return null;
}

// One run's interval on one surface (posts by default), or null for runs that read nothing as the operator's session.
//   reached_since    lo = the run's since
//   end_of_timeline  lo = -Infinity (the account's first post)
//   any other stop   lo = the deepest point read: the newest of the page's last 5 rows, or the oldest own post the
//                    timeline API served (its pages are cursor-contiguous), whichever is older.
// The pinned post is served first whatever the depth, so it is left out: it is the first row when that row is older
// than the second. On the replies tab the depth comes from the page rows alone: that tab shows a conversation from
// its older posts down, so the oldest own post served can be a year-old parent of yesterday's reply.
export function runInterval(runDir, handle, surface = 'posts') {
  const man = readJson(path.join(runDir, 'run.json'), null);
  if (!man || man.auth !== 'session') return null;
  const surf = (man.surfaces || []).find(s => s.surface === surface);
  if (!surf) return null;
  const h = handle.toLowerCase();
  const file = ['articles.jsonl.gz', 'articles.jsonl'].map(f => path.join(runDir, f)).find(f => fs.existsSync(f));
  const seen = new Set();
  const rows = (file ? readJsonl(file) : [])
    .filter(r => r.surface === surface && (r.handle || '').toLowerCase() === h && t(r.id) != null)
    .sort((a, b) => a.seq - b.seq)
    .filter(r => !seen.has(r.id) && seen.add(r.id));
  const pinned = surface === 'posts' && rows.length >= 2 && t(rows[0].id) < t(rows[1].id) ? rows[0].id : null;
  const stop = stopReason(runDir, surf);
  let lo;
  if (stop === 'reached_since') lo = Date.parse((surf.since || man.since) + 'T00:00:00Z');
  else if (stop === 'end_of_timeline') lo = -Infinity;
  else {
    const page = rows.filter(r => r.id !== pinned).slice(-5).map(r => t(r.id));
    const api = surface !== 'posts' ? [] : timelineOwnIds(runDir, handle, surface).filter(id => id !== pinned).map(t).filter(v => v != null);
    lo = Math.min(page.length ? Math.max(...page) : Infinity, api.length ? Math.min(...api) : Infinity);
    if (!Number.isFinite(lo)) return null;
  }
  // A run reads nothing older than its start; run.json files written before started_at existed fall back to run_id.
  const hi = Date.parse(man.started_at) || Date.parse(String(man.run_id).replace(/^(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)Z$/, '$1-$2-$3T$4:$5:$6Z'));
  return { run_id: man.run_id, stop, lo, hi };
}

// Each stretch a search query read to its end counts as read on both tabs: from:<handle> returns posts and replies.
// Search ends silently after about 750 rows, so a query that long did not reach its end, and it can answer with an
// empty page, so a query without rows was not read; a
// replies-only query (`only`) counts for the replies tab alone, and any other filtered query does not count. Search is not exhaustive: it returned 95% of the posts already stored for June 2024 (LESSONS J9).
export function searchIntervals(runDir, surface = 'posts') {
  const man = readJson(path.join(runDir, 'run.json'), null);
  if (!man || man.auth !== 'session') return [];
  return (man.surfaces || []).filter(s => s.surface === 'search' && s.stop_reason === 'end_of_timeline' && (s.only ? s.only === surface : !/filter:|filter%3A/.test(s.url || '')) && s.new_posts > 0 && s.new_posts < 600)
    .map(s => ({ run_id: `${man.run_id}:${s.since}`, stop: s.stop_reason, lo: Date.parse(s.since + 'T00:00:00Z'), hi: Date.parse(s.until + 'T00:00:00Z') }));
}

// A replies-only query X answered with an empty page in two separate runs, over days with no stored post or quote of the
// account either (the profile page is a second, independent source for those), found days without replies: they count
// as read on the replies tab. One empty answer, or one over days the account did post in, stays a gap (LESSONS J10, J17).
export function silentIntervals(dir, surface) {
  if (surface !== 'replies') return [];
  const rawRoot = path.join(dir, 'raw'), found = new Map();
  for (const r of fs.existsSync(rawRoot) ? fs.readdirSync(rawRoot).sort() : []) {
    const man = readJson(path.join(rawRoot, r, 'run.json'), null);
    if (!man || man.auth !== 'session') continue;
    for (const s of man.surfaces || []) {
      if (s.surface !== 'search' || s.only !== 'replies' || s.stop_reason !== 'empty_search' || !s.since || !s.until) continue;
      const k = `${s.since}..${s.until}`;
      found.set(k, (found.get(k) || new Set()).add(r));
    }
  }
  const twice = [...found].filter(([, runs]) => runs.size >= 2);
  if (!twice.length) return [];
  const file = path.join(dir, 'posts.jsonl');
  if (!fs.existsSync(file)) return [];
  const dates = readJsonl(file).filter(p => p.kind !== 'repost').map(p => t(p.id));
  return twice.map(([k, runs]) => {
    const [since, until] = k.split('..');
    return { run_id: `${[...runs].pop()}:${since}`, stop: 'empty_search', lo: Date.parse(since + 'T00:00:00Z'), hi: Date.parse(until + 'T00:00:00Z') };
  }).filter(iv => !dates.some(d => d >= iv.lo && d < iv.hi));
}

export function coverage(handle, surface = 'posts') {
  const dir = accountDir(handle);
  const acct = readJson(path.join(dir, 'account.json'), {}) || {};
  const rawRoot = path.join(dir, 'raw');
  const runIds = fs.existsSync(rawRoot) ? fs.readdirSync(rawRoot).sort() : [];
  const intervals = runIds.map(r => runInterval(path.join(rawRoot, r), handle, surface)).filter(Boolean);
  if (intervals.length) intervals.push(...runIds.flatMap(r => searchIntervals(path.join(rawRoot, r), surface)), ...silentIntervals(dir, surface));
  const startStr = windowStart(acct, runIds[runIds.length - 1], surface);
  if (!intervals.length) return { window_start: startStr, runs: 0, through: null, latest_run_start: null, contiguous: false, gap: null };
  let reach = startStr ? Date.parse(startStr + 'T00:00:00Z') : Math.min(...intervals.map(i => i.lo));
  const connected = [];
  for (const iv of [...intervals].sort((a, b) => a.lo - b.lo || a.hi - b.hi)) {
    if (iv.lo > reach) break;
    connected.push(iv.run_id);
    if (iv.hi > reach) reach = iv.hi;
  }
  const latest = Math.max(...intervals.map(i => i.hi));
  const next = intervals.filter(i => !connected.includes(i.run_id)).sort((a, b) => a.lo - b.lo)[0];
  return {
    window_start: startStr, runs: intervals.length, connected: connected.length,
    through: connected.length ? iso(reach) : null, latest_run_start: iso(latest), contiguous: connected.length > 0 && reach >= latest,
    gap: next ? { after: connected.length ? iso(reach) : startStr, next_run: next.run_id, next_reads_from: iso(next.lo) } : null,
  };
}

// The stretches of [from, latest run] that no stored run or finished search query read, oldest first, as whole UTC days
// (`until` is not included): what a --search A..B backfill still has to read. Unlike coverage(), which stops at the
// first hole, it looks behind every hole, and `from` may lie before the window start account.json records.
export function gaps(handle, surface = 'posts', from) { return gapsIn(accountDir(handle), handle, surface, from); }
export function gapsIn(dir, handle, surface = 'posts', from) {
  const rawRoot = path.join(dir, 'raw');
  const runIds = fs.existsSync(rawRoot) ? fs.readdirSync(rawRoot).sort() : [];
  const start = from || windowStart(readJson(path.join(dir, 'account.json'), {}), runIds[runIds.length - 1], surface);
  const intervals = runIds.map(r => path.join(rawRoot, r)).flatMap(d => [runInterval(d, handle, surface), ...searchIntervals(d, surface)]).concat(silentIntervals(dir, surface)).filter(Boolean);
  const out = [];
  if (!start) return out;
  let reach = Date.parse(start + 'T00:00:00Z');
  for (const iv of intervals.sort((a, b) => a.lo - b.lo || a.hi - b.hi)) {
    if (iv.lo > reach) out.push({ since: day(reach), until: day(Math.ceil(iv.lo / DAY) * DAY) });
    if (iv.hi > reach) reach = iv.hi;
  }
  return out;
}

// Whether a post X served is a reply dated in a stretch gaps() still lists for replies. A search that stopped partway
// leaves answers X had already sent; the batch that closes the gap reads them again, so they are not lost posts. Once
// no gap holds the date, the same post counts as missing. An answer to a deleted post has no in_reply_to_id; it still
// belongs to a conversation another post started.
export function awaitsReread(id, rec, ranges) {
  const d = snowflakeDate(id);
  const reply = rec && (rec.in_reply_to_id || (rec.conversation_id && rec.conversation_id !== id));
  return !!(reply && d) && ranges.some(g => d >= new Date(g.since + 'T00:00:00Z') && d < new Date(g.until + 'T00:00:00Z'));
}

// The --since an incremental capture uses: one day before the end of the contiguous stretch, so the run overlaps what
// is stored and its reached_since stop joins the chain. With no contiguous stretch it is the window start: a full read.
export function incrementalSince(cov) {
  if (!cov.through) return cov.window_start;
  const s = day(Date.parse(cov.through) - DAY);
  return cov.window_start && s < cov.window_start ? cov.window_start : s;
}

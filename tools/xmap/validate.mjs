#!/usr/bin/env node
// xmap validate: the acceptance gate. Prints one line per check and a final `pending=<n>`; exit 0 only at pending=0.
//   node tools/xmap/validate.mjs <handle> [--require-map | --data] [--allow-logged-out]
// --data is the gate of a daily data refresh: every data, run, xcheck and triage check, and every map check except
// that the map was written against the current dataset. A map older than the data is reported as map.lag (weekly map
// refresh), never as a pass of map.dataset_stamp_current.
// Data checks prove the dataset is internally consistent; map checks prove every citation and quotation in
// map.md resolves to a captured post, and that the map was written against the current dataset.
import fs from 'node:fs';
import path from 'node:path';
import { accountDir, readJson, readJsonl, snowflakeDate, cmpIdDesc, parseArgs } from './lib/util.mjs';
import { timelineOwnIds, loadNet } from './lib/net.mjs';
import { checkProtocols } from './lib/protocols.mjs';
import { coverage, runInterval, windowStart, gaps, awaitsReread } from './lib/coverage.mjs';

export const MAP_SECTIONS = ['Identity', 'Coverage', 'Themes', 'Theses and claims', 'Positions and predictions', 'Network', 'Sources and links', 'Signal posts', 'Open questions'];
const norm = s => s.normalize('NFKC').replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"').replace(/\s+/g, ' ').trim().toLowerCase();

// Stops that mean the surface was read to its intended end. Every other stop (max_posts, max_minutes, read_budget,
// server_error, page_error, blocked:*) leaves the window open unless the stored timeline responses prove otherwise.
const COMPLETE_STOPS = new Set(['reached_since', 'end_of_timeline', 'surface_cap', 'signin_wall', 'done']);

// Every quoted fragment on a line that cites posts must be verbatim from one of the posts cited on that line (its
// own text, or the text of the post it quotes or answers). Returns the fragments that are not.
export function inlineMisquotes(md, byId) {
  const bad = [];
  for (const line of md.split('\n')) {
    if (/^>/.test(line)) continue; // blockquote form has its own, stricter check
    const ids = [...line.matchAll(/\[p:(\d+)\]/g)].map(m => m[1]).filter(id => byId.has(id));
    if (!ids.length) continue;
    const hay = norm(ids.map(id => byId.get(id)).map(p => p.text + ' ' + ((p.quoted && p.quoted.text) || '') + ' ' + ((p.parent && p.parent.text) || '')).join(' \n '));
    for (const m of line.matchAll(/["\u201c]([^"\u201c\u201d]{2,}?)["\u201d]/g)) {
      const segs = m[1].split(/\s*(?:\[\u2026\]|\[\.\.\.\]|\u2026)\s*/).map(x => norm(x).replace(/[.,;:]$/, '')).filter(Boolean);
      if (!segs.every(x => hay.includes(x))) bad.push({ ids, fragment: m[1] });
    }
  }
  return bad;
}

export function validate(handle, opts = {}) {
  const dir = accountDir(handle); const res = [];
  const check = (name, ok, detail = '') => res.push({ name, ok: !!ok, detail });
  const posts = readJsonl(path.join(dir, 'posts.jsonl'));
  const stats = readJson(path.join(dir, 'stats.json'), null);
  const profile = readJson(path.join(dir, 'profile.json'), null);
  const byId = new Map(posts.map(p => [p.id, p]));

  check('data.posts_present', posts.length > 0, `posts=${posts.length}`);
  check('data.ids_unique', byId.size === posts.length);
  check('data.sorted_newest_first', posts.every((p, i) => !i || cmpIdDesc(posts[i - 1].id, p.id) < 0));
  const bad = posts.filter(p => !/^\d+$/.test(p.id) || !p.author || !p.url || typeof p.text !== 'string' || !['post', 'reply', 'quote', 'repost'].includes(p.kind));
  check('data.schema', !bad.length, bad.length ? `bad ids: ${bad.slice(0, 5).map(p => p.id).join(',')}` : '');
  check('data.created_at_matches_id', posts.every(p => { const d = snowflakeDate(p.id); return d ? d.toISOString() === p.created_at : p.created_at === null; }));
  const empty = posts.filter(p => !p.text && !p.media.length && !p.quoted && !p.links.length);
  check('data.no_empty_posts', !empty.length, empty.length ? `empty: ${empty.slice(0, 5).map(p => p.id).join(',')}` : '');
  check('data.profile', profile && profile.handle && profile.handle.toLowerCase() === handle.toLowerCase(), profile ? `followers=${profile.followers}` : 'profile.json missing');
  const acct = readJson(path.join(dir, 'account.json'), {}) || {};
  check('account.gate', (acct.gate && acct.gate.confirmed) || opts.allowLoggedOut, acct.gate && acct.gate.confirmed ? `confirmed=${acct.gate.confirmed}` : 'account.json has no gate.confirmed: the operator has not answered the review gate');
  check('data.stats_current', stats && stats.posts_total === posts.length, stats ? `stats.posts_total=${stats.posts_total}` : 'stats.json missing: run xmap stats');
  const lastRun = stats && stats.runs[stats.runs.length - 1];
  // The latest run passes when every surface was read to its intended end, or when it stopped early (blocked, error,
  // max_posts, max_minutes, read_budget, server_error) only after reading back past the configured window start: then
  // nothing inside the window is missing. How deep a stopped run read comes from lib/coverage.mjs (pinned post excluded).
  const sinceStr = windowStart(acct, lastRun && lastRun.run_id);
  const since = sinceStr ? new Date(sinceStr + 'T00:00:00Z') : null;
  const complete = lastRun && lastRun.status === 'ok' && lastRun.stops.length > 0 && lastRun.stops.every(x => COMPLETE_STOPS.has(x.slice(x.indexOf(':') + 1)));
  let covered = '';
  if (lastRun && !complete && since) {
    // Each surface that stopped early is judged against its own window start.
    const open = [...new Set(lastRun.stops.filter(x => !COMPLETE_STOPS.has(x.slice(x.indexOf(':') + 1))).map(x => x.slice(0, x.indexOf(':'))))];
    if (!open.length) open.push('posts');
    const parts = open.map(s => {
      const from = windowStart(acct, lastRun.run_id, s), iv = /^(posts|replies)$/.test(s) && runInterval(path.join(dir, 'raw', lastRun.run_id), handle, s);
      return iv && iv.lo < Date.parse(from + 'T00:00:00Z') ? `read back to ${new Date(iv.lo).toISOString().slice(0, 10)}, before since=${from}${s === 'posts' ? '' : ` (${s})`}` : null;
    });
    if (parts.every(Boolean)) covered = ` window_covered: ${parts.join('; ')}`;
  }
  // A search run reads chosen stretches, never the window from its newest post down. The window is then judged on all
  // runs together, by the same chains as data.contiguous and data.contiguous_replies below.
  if (lastRun && !complete && !covered && lastRun.stops.length && lastRun.stops.every(x => x.startsWith('search:'))
    && coverage(handle).contiguous && (c => !c.runs || c.contiguous)(coverage(handle, 'replies'))) covered = ' window_covered: by the runs together (search run)';
  check('run.latest_ok', lastRun && (complete || covered), lastRun ? `run=${lastRun.run_id} status=${lastRun.status} ${lastRun.stops.join(' ')}${covered}${complete || covered ? '' : ' (window not fully read)'}` : 'no run');
  // The runs together must read the window without a hole: an incremental run that stopped before reaching what was
  // already stored leaves posts nobody read, and no single-run check can see that.
  const cov = coverage(handle);
  if (cov.runs) check('data.contiguous', cov.contiguous, `window=${cov.window_start}..${cov.through} latest_run_start=${cov.latest_run_start} runs=${cov.connected}/${cov.runs}`
    + (cov.gap ? ` gap after ${cov.gap.after}: ${cov.gap.next_run} reads back only to ${cov.gap.next_reads_from} (bin/xmap run <handle> --incremental re-reads it)` : ''));
  const covR = coverage(handle, 'replies');
  if (covR.runs) check('data.contiguous_replies', covR.contiguous, `window=${covR.window_start}..${covR.through} latest_run_start=${covR.latest_run_start} runs=${covR.connected}/${covR.runs}`
    + (covR.gap ? ` gap after ${covR.gap.after}: ${covR.gap.next_run} reads back only to ${covR.gap.next_reads_from}` : ''));
  check('run.signed_in', (lastRun && lastRun.auth === 'session') || opts.allowLoggedOut, lastRun ? `auth=${lastRun.auth}` : '');
  const trunc = posts.filter(p => p.truncated).length;
  check('data.full_text', trunc === 0, `truncated=${trunc}`);

  // Cross-check of the page reading against the API responses the same pages requested (stored under raw/<run>/net/).
  // Internal consistency cannot catch a misread page: extractor 1.0.0 read every signed-in quote as a plain post and
  // every other check passed. Skipped for datasets with no stored timeline responses (signed-out captures).
  const rawRoot = path.join(dir, 'raw');
  const runDirs = fs.existsSync(rawRoot) ? fs.readdirSync(rawRoot).sort().map(r => path.join(rawRoot, r)) : [];
  const apiOwn = new Set(runDirs.flatMap(d => timelineOwnIds(d, handle)));
  if (apiOwn.size) {
    const inWindow = [...apiOwn].filter(id => { const d = snowflakeDate(id); return !since || !d || d >= since; });
    const net = loadNet(runDirs), absent = inWindow.filter(id => !byId.has(id));
    const unread = absent.length && sinceStr ? gaps(handle, 'replies', sinceStr) : [];
    const lost = absent.filter(id => !awaitsReread(id, net.get(id), unread)), later = absent.length - lost.length;
    check('xcheck.timeline_ids_captured', !lost.length, `api_own_in_window=${inWindow.length} missing_from_posts=${lost.length}${lost.length ? ' e.g. ' + lost.slice(0, 5).join(',') : ''}${later ? ` replies_in_unread_stretch=${later} (bin/xmap gaps ${handle} replies)` : ''}`);
    let both = 0, apiQ = 0; const diff = [];
    for (const id of apiOwn) {
      const p = byId.get(id), n = net.get(id);
      if (!p || !n) continue;
      both++;
      const a = !!n.quoted_id, d = !!(p.quoted && p.quoted.from !== 'net'); // from:'net' = the page showed no quote card
      if (a) apiQ++;
      if (a !== d) diff.push(id);
    }
    check('xcheck.quotes_agree', !diff.length, `compared=${both} api_quotes=${apiQ} disagree=${diff.length}${diff.length ? ' e.g. ' + diff.slice(0, 5).join(',') : ''}`);
  }

  // Relevance triage (when the account uses it): one decision per post, in posts.jsonl order, none left unjudged.
  const triageFile = path.join(dir, 'triage.jsonl');
  const triage = fs.existsSync(triageFile) ? readJsonl(triageFile) : null;
  if (triage) {
    const same = triage.length === posts.length && triage.every((t, i) => t.id === posts[i].id);
    const unjudged = triage.filter(t => /^review:/.test(t.reason || '')).length;
    check('triage.current', same && !unjudged, `triage=${triage.length} posts=${posts.length} kept=${triage.filter(t => t.keep).length} unjudged=${unjudged}${same ? '' : ' (stale: run xmap triage)'}`);
  }
  const kept = triage ? new Set(triage.filter(t => t.keep).map(t => t.id)) : null;

  const mapFile = path.join(dir, 'map.md');
  if (fs.existsSync(mapFile) || opts.requireMap) {
    const md = fs.existsSync(mapFile) ? fs.readFileSync(mapFile, 'utf8') : '';
    check('map.present', !!md);
    const stamp = md.match(/<!--\s*xmap:\s*posts=(\d+)\s+run=(\S+)\s*-->/);
    const current = stamp && stats && Number(stamp[1]) === stats.posts_total && stamp[2] === stats.latest_run;
    const stampDetail = stamp ? `map posts=${stamp[1]} run=${stamp[2]}; dataset posts=${stats && stats.posts_total} run=${stats && stats.latest_run}` : 'missing <!-- xmap: posts=N run=RUN_ID -->';
    if (opts.data && stamp && !current) {
      // A map behind the data is the expected state between weekly map refreshes. It still has to be a map of an
      // earlier state of this dataset: its run is stored and it counts no more posts than there are now.
      const known = stats && stats.runs.some(r => r.run_id === stamp[2]) && Number(stamp[1]) <= stats.posts_total;
      check('map.lag', known, `${stampDetail}; ${stats ? stats.posts_total - Number(stamp[1]) : '?'} posts newer than the map (weekly map refresh)`);
    } else check('map.dataset_stamp_current', current, stampDetail);
    const heads = [...md.matchAll(/^## (.+)$/gm)].map(m => m[1].trim());
    const missing = MAP_SECTIONS.filter(s => !heads.includes(s));
    check('map.sections', !missing.length, missing.length ? `missing: ${missing.join('; ')}` : '');
    const cites = [...md.matchAll(/\[p:(\d+)\]/g)].map(m => m[1]);
    const dangling = [...new Set(cites.filter(id => !byId.has(id)))];
    check('map.citations_resolve', cites.length > 0 && !dangling.length, `citations=${cites.length} unresolved=${dangling.slice(0, 8).join(',') || 0}`);
    if (kept) {
      const skipped = [...new Set(cites.filter(id => byId.has(id) && !kept.has(id)))];
      check('map.citations_kept', !skipped.length, `skipped posts cited: ${skipped.slice(0, 8).join(',') || 0}`);
    }
    // Every analytic section must rest on cited posts.
    const parts = md.split(/^## /m).slice(1).map(s => ({ head: s.split('\n')[0].trim(), body: s }));
    const uncited = parts.filter(s => ['Themes', 'Theses and claims', 'Positions and predictions', 'Signal posts'].includes(s.head) && !/\[p:\d+\]/.test(s.body) && !/^_?none (found|captured)/im.test(s.body)).map(s => s.head);
    check('map.sections_cited', !uncited.length, uncited.length ? `no citations in: ${uncited.join('; ')}` : '');
    // Quotations: a blockquote line `> "text" [p:ID]` must be verbatim from that post (or the post it quotes).
    const misq = [];
    for (const m of md.matchAll(/^>\s*["\u201c](.+?)["\u201d]\s*\[p:(\d+)\]/gm)) {
      const p = byId.get(m[2]); if (!p) continue;
      const hay = norm(p.text + ' ' + ((p.quoted && p.quoted.text) || ''));
      if (!m[1].split(/\s*(?:\[\u2026\]|\[\.\.\.\])\s*/).every(seg => hay.includes(norm(seg)))) misq.push(m[2]);
    }
    check('map.quotes_verbatim', !misq.length, misq.length ? `not verbatim: ${misq.slice(0, 8).join(',')}` : '');
    const inl = inlineMisquotes(md, byId);
    check('map.inline_quotes_verbatim', !inl.length, inl.length ? `${inl.length} not verbatim, e.g. ${inl.slice(0, 4).map(x => `"${x.fragment.slice(0, 50)}" [p:${x.ids[0]}]`).join(' | ')}` : '');
  }
  // The regimen ledger (accounts whose focus is protocols): every entry rests on its posts, and every regimen post the
  // map cites is in it, so an updated map cannot leave the protocol view behind.
  const ledger = readJson(path.join(dir, 'protocols.json'), null);
  if (ledger) for (const c of checkProtocols(ledger, byId, kept, fs.existsSync(mapFile) ? fs.readFileSync(mapFile, 'utf8') : '')) check(c.name, c.ok, c.detail);
  return res;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const a = parseArgs(process.argv.slice(2), { 'require-map': 'bool', 'allow-logged-out': 'bool', data: 'bool' });
  if (!a._[0] || (a.data && a['require-map'])) { console.error('usage: validate.mjs <handle> [--require-map | --data] [--allow-logged-out]'); process.exit(2); }
  const res = validate(a._[0].replace(/^@/, ''), { requireMap: a['require-map'], allowLoggedOut: a['allow-logged-out'], data: a.data });
  for (const r of res) console.log(`${r.ok ? 'ok  ' : 'FAIL'} ${r.name}${r.detail ? '  ' + r.detail : ''}`);
  const pending = res.filter(r => !r.ok).length;
  console.log(`pending=${pending}`);
  process.exit(pending ? 1 : 0);
}

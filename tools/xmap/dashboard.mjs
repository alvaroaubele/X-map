// bin/xmap dashboard: every mapped account -> dashboard/index.html, one self-contained page (no network needed
// except fonts). Built only from files in the repository, so it is as current as the last merged refresh:
// posts.jsonl, stats.json, profile.json, account.json, triage.jsonl, map.md and, where present, backtest/ and
// protocols.json (an account with a regimen ledger opens on the protocol view and has no ticker section).
// Deterministic: the same files give the same bytes, so a rebuild with no new data leaves no diff.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ROOT, readJson, readJsonl } from './lib/util.mjs';
import { esc, mapSections } from './lib/markdown.mjs';
import { protocolView } from './lib/protocols.mjs';
import { gapsIn } from './lib/coverage.mjs';

const TEXT_CAP = 700;
const QUOTE_CAP = 360;
const cut = (s, n) => (s && s.length > n ? s.slice(0, n - 1) + '…' : s || '');

function quarter(iso) { return `${iso.slice(0, 4)}-Q${Math.floor((Number(iso.slice(5, 7)) - 1) / 3) + 1}`; }

export function accountData(dir) {
  const handle = path.basename(dir);
  const posts = readJsonl(path.join(dir, 'posts.jsonl'));
  const stats = readJson(path.join(dir, 'stats.json'), null);
  if (!posts.length || !stats) return null;
  const profile = readJson(path.join(dir, 'profile.json'), {});
  const account = readJson(path.join(dir, 'account.json'), {});
  const triageFile = path.join(dir, 'triage.jsonl');
  const triage = fs.existsSync(triageFile) ? new Map(readJsonl(triageFile).map(t => [t.id, t.keep])) : null;
  const kept = p => (triage ? triage.get(p.id) === true : true);
  const byId = new Map(posts.map(p => [p.id, p]));

  // Activity per month, by kind, with the kept count beside it.
  const months = {};
  for (const p of posts) {
    const m = p.created_at.slice(0, 7);
    const row = (months[m] ||= { m, post: 0, quote: 0, reply: 0, repost: 0, kept: 0 });
    row[p.kind] = (row[p.kind] || 0) + 1;
    if (kept(p)) row.kept++;
  }
  // Fill empty months so gaps in posting show as gaps, not as compressed time.
  const keys = Object.keys(months).sort();
  const monthly = [];
  if (keys.length) {
    let [y, mo] = keys[0].split('-').map(Number);
    const [ly, lm] = keys[keys.length - 1].split('-').map(Number);
    while (y < ly || (y === ly && mo <= lm)) {
      const k = `${y}-${String(mo).padStart(2, '0')}`;
      monthly.push(months[k] || { m: k, post: 0, quote: 0, reply: 0, repost: 0, kept: 0 });
      if (++mo > 12) { mo = 1; y++; }
    }
  }

  // Tickers: own-text cashtags, counted per quarter, for the most-mentioned ones.
  const tickerTotals = new Map();
  for (const p of posts) for (const c of new Set(p.cashtags || [])) tickerTotals.set(c, (tickerTotals.get(c) || 0) + 1);
  const topTickers = [...tickerTotals].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 18).map(([t]) => t);
  const quarters = [...new Set(monthly.map(r => quarter(r.m)))];
  const tickerGrid = topTickers.map(t => {
    const counts = Object.fromEntries(quarters.map(q => [q, 0]));
    let last = null;
    for (const p of posts) if ((p.cashtags || []).includes(t)) { counts[quarter(p.created_at)]++; if (!last || p.created_at > last) last = p.created_at; }
    return { t, n: tickerTotals.get(t), last: last && last.slice(0, 10), q: quarters.map(q => counts[q]) };
  });

  // The post explorer: every post the map may cite (triage-kept, or all when there is no triage).
  const slim = p => ({
    id: p.id, a: p.author, t: p.created_at.slice(0, 16), k: p.kind, x: cut(p.text, TEXT_CAP),
    l: p.metrics?.likes ?? null, v: p.metrics?.views ?? null, c: p.cashtags?.length ? p.cashtags : undefined,
    q: p.quoted ? { h: p.quoted.handle, x: cut(p.quoted.text, QUOTE_CAP) } : undefined,
    r: p.parent ? { h: p.parent.handle, x: cut(p.parent.text || '', QUOTE_CAP) } : undefined,
    s: triage ? (kept(p) ? 1 : 0) : 1,
  });
  const explorer = posts.filter(kept).map(slim);

  const topReach = (stats.top_by_views || []).slice(0, 10).map((r, i) => ({ rank: i + 1, ...slim(byId.get(r.id) || { id: r.id, created_at: r.created_at, kind: r.kind, text: '' }) }));

  // The map, rendered, with citations resolved to the post's own permalink and date.
  const mapFile = path.join(dir, 'map.md');
  let map = null;
  if (fs.existsSync(mapFile)) {
    const md = fs.readFileSync(mapFile, 'utf8');
    const stamp = md.match(/<!--\s*xmap:\s*posts=(\d+)\s+run=(\S+)\s*-->/);
    const cite = id => {
      const p = byId.get(id);
      const href = `https://x.com/${p ? p.author : 'i/web'}/status/${id}`;
      const title = p ? `${p.created_at.slice(0, 10)} · ${cut(p.text, 140)}` : `post ${id}`;
      return `<a class="cite" href="${href}" target="_blank" rel="noopener" title="${esc(title)}" data-id="${id}">${p ? p.created_at.slice(0, 10) : id}</a>`;
    };
    map = {
      stamp_posts: stamp ? Number(stamp[1]) : null, stamp_run: stamp ? stamp[2] : null,
      lag: stamp ? stats.posts_total - Number(stamp[1]) : null,
      sections: mapSections(md, cite),
    };
  }

  // The regimen ledger, with the stretches of replies nobody has read yet, so a thin lane is not taken for a pause.
  const ledger = readJson(path.join(dir, 'protocols.json'), null);
  const since = account.capture?.since;
  const protocol = ledger ? protocolView(ledger, posts, kept, posts.find(p => !p.pinned)?.created_at || stats.window?.newest,
    account.capture?.surfaces?.includes('replies') ? gapsIn(dir, handle, 'replies', since) : []) : null;

  const latest = stats.runs.find(r => r.run_id === stats.latest_run) || {};
  const newestOwn = posts.find(p => !p.pinned && p.author?.toLowerCase() === handle)?.created_at || stats.window?.newest;

  return {
    handle, name: profile.name || handle, bio: profile.bio || '', location: profile.location || '',
    website: profile.website?.url || null, avatar: profile.avatar || null, verified: !!profile.verified,
    followers: profile.followers || null, following: profile.following || null, posts_count: profile.posts_count || null,
    profile_at: profile.captured_at || null,
    focus: account.focus || '', since: account.capture?.since || null, surfaces: account.capture?.surfaces || [],
    added: account.added || null,
    totals: {
      posts: stats.posts_total, kept: triage ? posts.filter(kept).length : null, by_kind: stats.by_kind,
      median: stats.engagement_median_own || {}, window: stats.window, newest_own: newestOwn,
    },
    runs: stats.runs.map(r => ({ id: r.run_id, status: r.status, auth: r.auth, n: r.posts_captured, stops: r.stops, since: r.since, incremental: !!r.incremental })),
    latest_run: stats.latest_run, latest_status: latest.status || null, latest_stops: latest.stops || [],
    monthly, quarters, tickerGrid, explorer, topReach,
    network: {
      quoted: (stats.top_quoted_authors || []).filter(x => x.key !== handle).slice(0, 12),
      answered: Object.values(posts.reduce((m, p) => { if (p.parent) { const k = p.parent.handle.toLowerCase(); (m[k] ||= { key: k, n: 0 }).n++; } return m; }, {})).sort((a, b) => b.n - a.n || (a.key < b.key ? -1 : 1)).slice(0, 12),
      mentions: (stats.top_mentions || []).filter(x => x.key !== handle).slice(0, 12),
      domains: (stats.top_domains || []).slice(0, 12),
      self_quotes: (stats.top_quoted_authors || []).find(x => x.key === handle)?.n || 0,
    },
    map,
    book: backtestData(dir, byId),
    protocol,
  };
}

// Optional per-account trade analysis (accounts/<handle>/backtest/): a one-off study with its own as-of date.
function backtestData(dir, byId) {
  const bt = readJson(path.join(dir, 'backtest', 'backtest.json'), null);
  if (!bt) return null;
  const ledger = readJson(path.join(dir, 'backtest', 'ledger.json'), {});
  const trades = (bt.trades || []).filter(t => t.priced && t.bucket === 'headline' && typeof t.return === 'number')
    .map(t => ({ t: t.ticker, leg: t.leg, dir: t.direction, inst: t.instrument, in: t.entry_date, out: t.exit_date, status: t.status,
      r: t.return, spy: t.spy_return, ex: t.excess_vs_spy, days: t.holding_days, stale: !!t.stale_mark, proxy: !!t.option_proxy, ids: t.post_ids || [] }));
  const eq = bt.aggregates_equal_weight || {};
  const scen = bt.aggregates_book_weighted?.scenarios?.A_base;
  let curve = null;
  if (scen?.segments?.length) {
    let pv = 100, sv = 100;
    curve = [{ d: scen.segments[0].start_bar, p: 100, s: 100 }];
    for (const g of scen.segments) { pv *= 1 + g.portfolio_return; sv *= 1 + g.spy_return; curve.push({ d: g.end_bar, p: +pv.toFixed(2), s: +sv.toFixed(2), basis: g.weights_basis }); }
  }
  const verdicts = {};
  for (const c of bt.claims_check || []) verdicts[c.verdict] = (verdicts[c.verdict] || 0) + 1;
  const cp = bt.current_portfolio || {};
  return {
    as_of: bt.meta?.as_of || null, method: bt.meta?.method || [],
    headline: eq.headline_all || null, closed: eq.headline_closed_or_windowed_only || null, ex_stale: eq.headline_ex_stale_marks || null,
    book: scen ? { cum: scen.cumulative_return, spy: scen.spy_cumulative_return, ex: scen.excess_vs_spy, from: scen.start_bar, to: scen.end_bar } : null,
    curve, trades, verdicts,
    current: {
      start: cp.start_book || null,
      changes: (cp.later_changes || []).map(c => ({ ...c, url: byId.get(c.post_id) ? `https://x.com/${byId.get(c.post_id).author}/status/${c.post_id}` : null })),
      holdings: (cp.holdings || []).map(h => ({ t: h.ticker, status: h.status, w: h.weight_last_stated, note: h.contradiction || h.note || '', close: h.latest_close || null })),
      reading: cp.reading || null,
    },
    bullish: (ledger.current_bullish?.themes || []).map(t => ({ theme: t.theme, stance: t.stance, n: t.mentions_in_period, latest: t.latest_date, quote: t.quote, post: t.quote_post || t.latest_post, note: t.note })),
    bullish_since: ledger.current_bullish?.period_start || null,
  };
}

export function buildDashboard(root = ROOT) {
  const adir = path.join(root, 'accounts');
  const accounts = (fs.existsSync(adir) ? fs.readdirSync(adir) : []).sort()
    .map(h => path.join(adir, h)).filter(d => fs.statSync(d).isDirectory()).map(accountData).filter(Boolean);
  const built = accounts.map(a => a.latest_run).sort().pop() || null;
  const data = { built_from_run: built, accounts };
  const json = JSON.stringify(data).replace(/</g, '\\u003c').replace(/[\u2028\u2029]/g, c => '\\u' + c.charCodeAt(0).toString(16));
  const tpl = fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), 'dashboard.template.html'), 'utf8');
  return { html: tpl.replace('/*__XMAP_DATA__*/null', () => json), data };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const out = path.join(ROOT, 'dashboard', 'index.html');
  const { html, data } = buildDashboard();
  fs.mkdirSync(path.dirname(out), { recursive: true });
  const before = fs.existsSync(out) ? fs.readFileSync(out, 'utf8') : null;
  fs.writeFileSync(out, html);
  for (const a of data.accounts) console.log(`account=@${a.handle} posts=${a.totals.posts} kept=${a.totals.kept ?? 'all'} explorer=${a.explorer.length} map=${a.map ? `lag ${a.map.lag}` : 'none'} backtest=${a.book ? a.book.as_of : 'none'}`);
  console.log(`wrote ${path.relative(ROOT, out)} bytes=${Buffer.byteLength(html)} accounts=${data.accounts.length} ${before === html ? 'unchanged' : 'changed'}`);
  // --fragment <file>: the same page without the document wrapper, for publishing as a claude.ai Artifact (which
  // supplies its own doctype, head and body). Write it outside the repository; it is not committed.
  const fi = process.argv.indexOf('--fragment');
  if (fi > 0 && process.argv[fi + 1]) {
    const frag = pageFragment(html);
    fs.writeFileSync(process.argv[fi + 1], frag);
    console.log(`wrote fragment ${process.argv[fi + 1]} bytes=${Buffer.byteLength(frag)}`);
  }
}

export function pageFragment(html) {
  const start = html.indexOf('<!--page-->');
  if (start < 0) throw new Error('template lacks <!--page--> marker');
  return html.slice(start + '<!--page-->\n'.length)
    .replace('</head>\n<body>\n<!--body-->\n', '')
    .replace('<!--/body-->\n</body>\n</html>\n', '');
}


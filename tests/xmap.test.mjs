import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'xmap-test-'));
process.env.XMAP_ROOT = tmp; // isolate accounts/ for this test process
const { snowflakeDate, parseMetrics, cmpIdDesc, netOperationKept } = await import('../tools/xmap/lib/util.mjs');
const { normalize, entities } = await import('../tools/xmap/normalize.mjs');
const { stats } = await import('../tools/xmap/stats.mjs');
const { validate, MAP_SECTIONS } = await import('../tools/xmap/validate.mjs');
const { firstPass, triage } = await import('../tools/xmap/triage.mjs');

test('snowflake id -> exact UTC time; pre-snowflake ids yield null', () => {
  assert.equal(snowflakeDate('1926763616964899185').toISOString().slice(0, 10), '2025-05-25');
  assert.equal(snowflakeDate('20'), null);
  assert.ok(cmpIdDesc('2126204678702792894', '1926763616964899185') < 0);
});

test('metrics label -> exact integers', () => {
  assert.deepEqual(parseMetrics('11 replies, 35 reposts, 547 likes, 124 bookmarks, 135384 views'), { replies: 11, reposts: 35, likes: 547, bookmarks: 124, views: 135384 });
  assert.deepEqual(parseMetrics('1 reply, 1 repost, 1 like, 1,204 views'), { replies: 1, reposts: 1, likes: 1, views: 1204 });
  assert.deepEqual(parseMetrics(''), {});
  // Signed-in: the viewer's own Liked/Reposted/Bookmarked state sits between the counts.
  assert.deepEqual(parseMetrics('3 replies, 1 repost, 82 likes, Liked, 1 bookmark, 2448 views'), { replies: 3, reposts: 1, likes: 82, bookmarks: 1, views: 2448 });
  assert.deepEqual(parseMetrics('2 reposts, Reposted, 145 likes, Liked, 12 bookmarks, Bookmarked, 6730 views'), { reposts: 2, likes: 145, bookmarks: 12, views: 6730 });
});

test('entities', () => {
  const e = entities('long $NVDA and $brk.b vs @Austen, not a@b.com #AI costs $20');
  assert.deepEqual(e.cashtags, ['NVDA', 'BRK.B']);
  assert.deepEqual(e.mentions, ['austen']);
  assert.deepEqual(e.hashtags, ['ai']);
});

// Render a saved page at its x.com URL (so relative links resolve as on X) with every other request aborted.
async function extractFixture(file) {
  const { chromium } = createRequire(import.meta.url)('playwright');
  const browser = await chromium.launch();
  const page = await browser.newPage();
  await page.route('**/*', r => (r.request().url().startsWith('https://x.com/astridwilde') ? r.fulfill({ contentType: 'text/html; charset=utf-8', body: fs.readFileSync(path.join(here, 'fixtures', file), 'utf8') }) : r.abort()));
  await page.goto('https://x.com/astridwilde');
  const snap = await page.evaluate(fs.readFileSync(path.join(here, '../tools/xmap/extract.js'), 'utf8'));
  await browser.close();
  return snap;
}

test('block signals come from X, never from what posts, bios or the sidebar say', async () => {
  const { chromium } = createRequire(import.meta.url)('playwright');
  const browser = await chromium.launch(); const page = await browser.newPage();
  const src = fs.readFileSync(path.join(here, '../tools/xmap/extract.js'), 'utf8');
  const signals = async html => { await page.setContent(`<main>${html}</main>`); return (await page.evaluate(src)).signals; };
  const words = 'the rate limiting appears to have stopped. captcha. something went wrong. sign in to X';
  let s = await signals(`<article>${words}</article><div data-testid="sidebarColumn">${words}</div><div data-testid="UserDescription">${words}</div><div style="display:none">${words}</div>`);
  assert.deepEqual(s, { login_flow: false, challenge: false, rate_limited: false, error: false, signin_wall: false });
  s = await signals('<article>hi</article><div><span>Rate limit exceeded</span></div>');
  assert.equal(s.rate_limited, true);
  s = await signals('<div>Verify you are human</div>');
  assert.equal(s.challenge, true);
  await browser.close();
});

let snapshot;
test('extractor reads the real profile markup', async () => {
  snapshot = await extractFixture('profile-logged-out.html');

  assert.equal(snapshot.profile.handle, 'astridwilde');
  assert.equal(snapshot.profile.user_id, '52549030');
  assert.equal(snapshot.profile.joined, 'Joined June 2009');
  assert.equal(snapshot.profile.location, 'San Francisco, CA');
  assert.equal(snapshot.profile.website.text, 'inheritance.ai');
  assert.match(snapshot.profile.bio, /menial labor/);
  assert.equal(snapshot.profile.following, '8,273');
  assert.equal(snapshot.posts.length, 5, 'top-level posts only; quoted posts are nested');

  const pinned = snapshot.posts[0];
  assert.equal(pinned.id, '1926763616964899185');
  assert.equal(pinned.context, 'Pinned');
  assert.equal(pinned.text, 'do less\n\ndo it well\n\ndo it for a long time');
  assert.match(pinned.metrics_label, /547 likes/);
  assert.equal(pinned.quoted, null);

  const quote = snapshot.posts[2];
  assert.equal(quote.text, 'real btw');
  assert.equal(quote.quoted.handle, 'MingfeiGuo');
  assert.match(quote.quoted.text, /https:\/\/github\.com\/guoriyue\/z123/, 't.co links expand to the real URL');
  assert.equal(snapshot.posts[1].quoted.media[0].type, 'video');
  assert.ok(snapshot.posts.every(p => p.handle === 'astridwilde' && p.raw_html.startsWith('<article')));
});

test('normalize -> stats -> validate, including map citation and quotation checks', async () => {
  const dir = path.join(tmp, 'accounts', 'astridwilde');
  const mkRun = (runId, rows, auth = 'session') => {
    const rd = path.join(dir, 'raw', runId); fs.mkdirSync(rd, { recursive: true });
    fs.writeFileSync(path.join(rd, 'articles.jsonl.gz'), zlib.gzipSync(rows.map((p, i) => JSON.stringify({ run_id: runId, surface: 'posts', seq: i, captured_at: '2026-11-27T10:00:00.000Z', ...p })).join('\n')));
    fs.writeFileSync(path.join(rd, 'run.json'), JSON.stringify({ run_id: runId, handle: 'astridwilde', status: 'ok', auth, posts_captured: rows.length, since: '2026-08-29', profile: snapshot.profile, surfaces: [{ surface: 'posts', stop_reason: 'reached_since' }] }));
  };
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'account.json'), JSON.stringify({ handle: 'astridwilde', gate: { confirmed: '2026-11-27' }, capture: { since: '2026-08-29' } }));
  mkRun('20261127T100000Z', snapshot.posts);
  let r = await normalize('astridwilde');
  assert.equal(r.posts, 5);
  // A second run re-observing the same posts is an idempotent upsert, and a clipped re-observation never replaces full text.
  mkRun('20261127T110000Z', [{ ...snapshot.posts[0], text: 'do less', truncated: true }]);
  r = await normalize('astridwilde');
  assert.equal(r.posts, 5);
  const posts = fs.readFileSync(path.join(dir, 'posts.jsonl'), 'utf8').trim().split('\n').map(l => JSON.parse(l));
  const pinned = posts.find(p => p.id === '1926763616964899185');
  assert.equal(pinned.text, 'do less\n\ndo it well\n\ndo it for a long time');
  assert.equal(pinned.created_at.slice(0, 10), '2025-05-25');
  assert.deepEqual(pinned.runs, ['20261127T100000Z', '20261127T110000Z']);
  assert.equal(posts.filter(p => p.kind === 'quote').length, 4);
  assert.equal(pinned.metrics.views, 135384);

  const s = stats('astridwilde');
  assert.equal(s.posts_total, 5);
  assert.equal(s.top_quoted_authors.length, 4);
  assert.equal(s.top_domains[0].key, 'github.com');
  let res = validate('astridwilde');
  assert.deepEqual(res.filter(x => !x.ok).map(x => x.name), []);

  const sections = MAP_SECTIONS.map(h => `## ${h}\n\nClaim grounded in a post [p:1926763616964899185].\n`).join('\n');
  const good = `# @astridwilde\n<!-- xmap: posts=5 run=20261127T110000Z -->\n\n${sections}\n> "do it well [...] do it for a long time" [p:1926763616964899185]\n`;
  fs.writeFileSync(path.join(dir, 'map.md'), good);
  assert.deepEqual(validate('astridwilde').filter(x => !x.ok).map(x => x.name), []);

  fs.writeFileSync(path.join(dir, 'map.md'), good.replace('posts=5', 'posts=4') + '\n> "do more" [p:1926763616964899185]\nInvented [p:111].\n');
  assert.deepEqual(validate('astridwilde').filter(x => !x.ok).map(x => x.name), ['map.dataset_stamp_current', 'map.citations_resolve', 'map.quotes_verbatim']);
});

// Signed-in X renders quotes as [role=link] cards with no nested article and no permalink, puts social context
// inside the article's single wrapper, and gives t.co anchors no title. Extractor 1.0.0 read every one of these
// posts as a plain post (run 20261127T101916Z: 508 rows, 0 quotes, against 379 quotes in the page's own API data).
let signedIn;
test('extractor reads the signed-in timeline markup', async () => {
  signedIn = await extractFixture('profile-signed-in.html');
  const by = Object.fromEntries(signedIn.posts.map(p => [p.id, p]));
  assert.equal(signedIn.posts.length, 10);
  assert.ok(signedIn.posts.every(p => p.handle === 'astridwilde' && p.name === 'Astrid Wilde 🌞'));

  assert.equal(by['1926763616964899185'].context, 'Pinned');
  assert.ok(signedIn.posts.filter(p => p.id !== '1926763616964899185').every(p => p.context === ''));

  // Quote card: the quoted post's author, time, text and media belong to `quoted`, not to the quoting post.
  const q = by['2126204678702792894'];
  assert.equal(q.text, 'me and who');
  assert.deepEqual(q.media, []);
  assert.equal(q.quoted.handle, 'equine__dentist');
  assert.equal(q.quoted.name, 'horse dentist');
  assert.equal(q.quoted.text, 'can i come over and bother you like this');
  assert.equal(q.quoted.created_at, '2026-11-27T01:01:00.000Z');
  assert.equal(q.quoted.media[0].type, 'video');
  assert.equal(q.quoted.id, null, 'a signed-in quote card carries no permalink');

  // "Replying to" inside a quote card describes the quoted post.
  const qr = by['2121320982778724718'];
  assert.deepEqual(qr.replying_to, []);
  assert.deepEqual(qr.quoted.replying_to, ['astridwilde', 'XtineFang']);

  // Community-note links on a quoted post are neither the account's links nor the quoted author's.
  const noted = by['2121100560640491939'];
  assert.deepEqual(noted.links, []);
  assert.deepEqual(noted.quoted.links, []);
  assert.equal(noted.quoted.handle, 'zack_overflow');

  // Quote of a quote: the inner preview is nested, not merged into the quoted text.
  const qq = by['2125440798909251770'];
  assert.equal(qq.quoted.handle, 'KyleAdamsStocks');
  assert.doesNotMatch(qq.quoted.text, /FinX/);
  assert.equal(qq.quoted.quoted.handle, 'siyul');
  assert.match(qq.text, /accumulating \$QURE doesn't seem dumb/);

  // Unavailable quoted post (bare nested article) and an in-site link in the text.
  const un = by['2122027924832616721'];
  assert.deepEqual(un.quoted, { unavailable: true, text: 'This post is unavailable.' });
  assert.match(un.text, /thx +https:\/\/x\.com\/Xintuihao\/status\/2060198995067359521$/);
  assert.deepEqual(un.links.map(l => l.url), ['https://x.com/Xintuihao/status/2060198995067359521']);
  assert.equal(un.media.length, 4);

  // t.co in text stays t.co in the DOM read (no title signed-in); X's policy-label links are never links.
  assert.equal(by['2115235119292469400'].text, 'opt out at https://t.co/f1um7Ge4ru');
  assert.ok(signedIn.posts.every(p => [...p.links, ...((p.quoted && p.quoted.links) || [])].every(l => !/help\.x\.com/.test(l.url))));
  assert.equal(by['2112010612159156714'].quoted.handle, 'adriasmonica');
});

test('normalize re-reads stale rows from raw_html and fills gaps from the run\'s API responses', async () => {
  const dir = path.join(tmp, 'accounts', 'signedin');
  const runId = '20261127T101916Z', rd = path.join(dir, 'raw', runId);
  fs.mkdirSync(path.join(rd, 'net'), { recursive: true });
  // Rows as extractor 1.0.0 recorded them from this markup: no quote, no name, no context.
  const stale = signedIn.posts.map((p, i) => ({ run_id: runId, surface: 'posts', seq: i, captured_at: '2026-11-27T10:20:00.000Z', extractor_version: '1.0.0', ...p, handle: 'signedin', name: '', context: '', quoted: null, raw_html: p.raw_html.replaceAll('astridwilde', 'signedin') }));
  // One row as X has rendered the label since late 2026: no view count in it.
  stale[0].raw_html = stale[0].raw_html.replace(/, \d[\d,]* views/, '');
  fs.writeFileSync(path.join(rd, 'articles.jsonl.gz'), zlib.gzipSync(stale.map(r => JSON.stringify(r)).join('\n')));
  fs.writeFileSync(path.join(rd, 'run.json'), JSON.stringify({ run_id: runId, handle: 'signedin', status: 'ok', auth: 'session', posts_captured: stale.length, since: '2026-08-29', profile: { ...snapshot.profile, handle: 'signedin' }, surfaces: [{ surface: 'posts', stop_reason: 'reached_since' }] }));
  fs.writeFileSync(path.join(rd, 'net', '0001-UserByScreenName.json.gz'), zlib.gzipSync(fs.readFileSync(path.join(here, 'fixtures/net-UserByScreenName.json'), 'utf8').replaceAll('"astridwilde"', '"signedin"')));
  fs.writeFileSync(path.join(rd, 'net', '0000-UserOriginalsTimeline.json.gz'), zlib.gzipSync(fs.readFileSync(path.join(here, 'fixtures/net-UserOriginalsTimeline.json'), 'utf8').replaceAll('"astridwilde"', '"signedin"')));

  const r = await normalize('signedin');
  assert.equal(r.reparsed, 10);
  const posts = Object.fromEntries(fs.readFileSync(path.join(dir, 'posts.jsonl'), 'utf8').trim().split('\n').map(l => JSON.parse(l)).map(p => [p.id, p]));
  assert.equal(posts['1926763616964899185'].pinned, true);
  assert.equal(posts['1926763616964899185'].metrics.views, 135386, 'view count from the API record when the label has none');
  assert.equal(posts['2126204678702792894'].kind, 'quote');
  assert.equal(posts['2126204678702792894'].author_name, 'Astrid Wilde 🌞');
  // Quoted id from the API record; the card text stays what the page showed.
  assert.equal(posts['2126204678702792894'].quoted.id, '2126119062161805803');
  assert.equal(posts['2126204678702792894'].quoted.url, 'https://x.com/equine__dentist/status/2126119062161805803');
  assert.equal(posts['2126204678702792894'].quoted.text, 'can i come over and bother you like this');
  assert.equal(posts['2122027924832616721'].quoted.unavailable, true);
  assert.equal(posts['2122027924832616721'].quoted.id, '2060198995067359521');
  // t.co expanded; a link card's hidden URL recovered; self-thread continuations are replies.
  assert.equal(posts['2115235119292469400'].text, 'opt out at https://redact.dev');
  assert.deepEqual(posts['2115235119292469400'].links, ['https://redact.dev']);
  assert.deepEqual(posts['2122108846810505404'].links, ['https://youtu.be/ZOfbixoufTU']);
  assert.equal(posts['2124430544822034647'].kind, 'reply');
  assert.deepEqual(posts['2124430544822034647'].replying_to, ['signedin']);
  assert.equal(posts['2124430544822034647'].in_reply_to_id, '2124429042900521400');

  // Profile: the page's own user record wins over the DOM header read (which 1.0.0 got wrong signed-in).
  const prof = JSON.parse(fs.readFileSync(path.join(dir, 'profile.json'), 'utf8'));
  assert.equal(prof.source, 'api');
  assert.equal(prof.name, 'Astrid Wilde 🌞');
  assert.equal(prof.user_id, '52549030');
  assert.equal(prof.bio, 'male ☼ we will end human menial labor this decade ☼');
  assert.equal(prof.website.url, 'https://inheritance.ai');
  assert.equal(prof.joined, 'Joined June 2009');
  assert.equal(prof.followers, '20,037');
  assert.equal(prof.posts_count, '42,007 posts');

  const s = stats('signedin');
  assert.deepEqual(s.by_kind, { post: 1, quote: 7, reply: 2 });
  assert.equal(s.top_domains.find(d => d.key === 'youtu.be').n, 1);
  // No account.json yet: the review gate has not been answered, and validate says so.
  assert.ok(validate('signedin').some(x => x.name === 'account.gate' && !x.ok));
  fs.writeFileSync(path.join(dir, 'account.json'), JSON.stringify({ handle: 'signedin', gate: { confirmed: '2026-11-27' }, capture: { since: '2026-08-29' } }));
  // The fixture page shows the first 10 posts of a timeline response that served more: the cross-check reports the
  // posts X served inside the window that the page reading does not hold. Quotes agree with the API on all 10.
  let res = validate('signedin');
  assert.deepEqual(res.filter(x => !x.ok).map(x => x.name), ['xcheck.timeline_ids_captured']);
  assert.match(res.find(x => x.name === 'xcheck.quotes_agree').detail, /compared=10 api_quotes=\d+ disagree=0/);
  // A window that starts after everything the page did not render: nothing inside it is missing.
  const held = Object.keys(posts).map(id => snowflakeDate(id)).filter(Boolean).sort((a, b) => a - b);
  const pinnedOut = held.filter(d => d > new Date('2026-01-01'));
  fs.writeFileSync(path.join(dir, 'account.json'), JSON.stringify({ handle: 'signedin', gate: { confirmed: '2026-11-27' }, capture: { since: pinnedOut[0].toISOString().slice(0, 10) } }));
  const lostNow = validate('signedin').find(x => x.name === 'xcheck.timeline_ids_captured');
  assert.match(lostNow.detail, /api_own_in_window=\d+ missing_from_posts=\d+/);

  // Regression for extractor 1.0.0 (docs/LESSONS.md A2): a quote the page reading holds as a plain post, or one
  // the API had to supply because the page showed no card, fails the cross-check.
  const file = path.join(dir, 'posts.jsonl'), orig = fs.readFileSync(file, 'utf8');
  const rows = orig.trim().split('\n').map(l => JSON.parse(l));
  const q = rows.find(p => p.id === '2126204678702792894');
  const saved = q.quoted;
  q.quoted = null; q.kind = 'post';
  fs.writeFileSync(file, rows.map(r => JSON.stringify(r)).join('\n') + '\n');
  assert.match(validate('signedin').find(x => x.name === 'xcheck.quotes_agree').detail, /disagree=1 e\.g\. 2126204678702792894/);
  q.quoted = { ...saved, from: 'net' }; q.kind = 'quote';
  fs.writeFileSync(file, rows.map(r => JSON.stringify(r)).join('\n') + '\n');
  assert.ok(!validate('signedin').find(x => x.name === 'xcheck.quotes_agree').ok);
  fs.writeFileSync(file, orig);

  // run.latest_ok is about the window, not the exit status: a run that ended "ok" on max_posts has not read the
  // window unless X had already served own posts from before its start.
  const runFile = path.join(rd, 'run.json'), man = JSON.parse(fs.readFileSync(runFile, 'utf8'));
  const setStop = (status, stop) => { fs.writeFileSync(runFile, JSON.stringify({ ...man, status, surfaces: [{ surface: 'posts', stop_reason: stop }] })); stats('signedin'); };
  const latestOk = () => validate('signedin').find(x => x.name === 'run.latest_ok');
  const setSince = d => fs.writeFileSync(path.join(dir, 'account.json'), JSON.stringify({ handle: 'signedin', gate: { confirmed: '2026-11-27' }, capture: { since: d } }));
  setSince('2020-01-01');
  for (const stop of ['max_posts', 'max_minutes', 'read_budget', 'server_error']) { setStop('ok', stop); assert.ok(!latestOk().ok, `${stop} leaves the window open`); }
  assert.match(latestOk().detail, /window not fully read/);
  setStop('blocked', 'blocked:rate_limited'); assert.ok(!latestOk().ok);
  setStop('ok', 'reached_since'); assert.ok(latestOk().ok);
  setSince('2026-11-27'); // X served own posts older than this
  setStop('ok', 'max_posts'); assert.match(latestOk().detail, /window_covered/);
  setStop('blocked', 'blocked:rate_limited'); assert.ok(latestOk().ok);
});

test('capture stores only target-profile API responses, never operator-session ones', () => {
  for (const op of ['UserByScreenName', 'UserOriginalsTimeline', 'UserTweetsAndReplies', 'UserRepliesTimeline', 'UserTweets', 'TweetDetail', 'ProfileSpotlightsQuery']) assert.ok(netOperationKept(op), op);
  for (const op of ['grokAccountJwtQuery', 'HomeTimeline', 'SidebarUserRecommendations', 'ExploreSidebar', 'PinnedTimelines', 'useStoryTopicQuery']) assert.ok(!netOperationKept(op), op);
  const src = fs.readFileSync(path.join(here, '..', 'tools', 'xmap', 'capture.mjs'), 'utf8');
  assert.match(src, /if \(!netOperationKept\(op\)\) return;/);
  // A timeline server error is retried through the page's own Retry button, bounded at two attempts.
  assert.match(src, /stale >= 3 && timelineError && retries < 3/);
  assert.match(src, /getByText\(\/\^\(Retry\|Try again\)\$\/\)/);
});

test('triage first pass: filler, bare reactions and empty quotes skip; tickers and substance keep; the rest is review', () => {
  const p = (text, extra = {}) => ({ kind: 'quote', text, links: [], cashtags: [], ...extra });
  assert.equal(firstPass(p('requesting more of this on the timeline, forever!!')).decision, 'skip');
  assert.equal(firstPass(p("he's right")).decision, 'skip', 'one-line agreement skips even though the quoted post has content');
  assert.equal(firstPass(p('cosigned')).decision, 'skip');
  assert.equal(firstPass(p('🎯')).decision, 'skip');
  assert.equal(firstPass(p('i audibly gasped')).decision, 'review');
  assert.equal(firstPass(p('suddenly feeling very uncreative for buying $TAN', { cashtags: ['TAN'] })).decision, 'keep');
  assert.equal(firstPass(p('opt out at https://redact.dev', { links: ['https://redact.dev'] })).decision, 'keep');
  assert.equal(firstPass(p('we used to do product engineering now we do data engineering pick an industry, make better sensors for an economically valuable modality')).decision, 'keep');
  assert.equal(firstPass(p('the era of high margin software is over')).decision, 'review', 'short theses need judgment, not a word count');
  assert.equal(firstPass({ kind: 'repost', text: 'anything', links: [], cashtags: [] }).decision, 'skip');
});

test('triage writes one decision per post, applies overrides, and validate enforces it', () => {
  const dir = path.join(tmp, 'accounts', 'astridwilde'); // dataset from the normalize test above
  const posts = fs.readFileSync(path.join(dir, 'posts.jsonl'), 'utf8').trim().split('\n').map(l => JSON.parse(l));
  fs.rmSync(path.join(dir, 'triage_overrides.jsonl'), { force: true });
  let r = triage('astridwilde');
  assert.equal(r.posts, posts.length);
  const reviewIds = fs.readFileSync(path.join(dir, 'triage.jsonl'), 'utf8').trim().split('\n').map(l => JSON.parse(l)).filter(t => t.reason.startsWith('review:')).map(t => t.id);
  assert.equal(r.unjudged, reviewIds.length);
  if (reviewIds.length) assert.ok(validate('astridwilde').some(x => x.name === 'triage.current' && !x.ok), 'unjudged review posts fail triage.current');
  // Judge every review post; reverse one first-pass keep on reading.
  const pinned = '1926763616964899185';
  const lines = [...reviewIds.map(id => ({ id, keep: id !== pinned, reason: 'test judgment' })), ...(reviewIds.includes(pinned) ? [] : [{ id: pinned, keep: false, reason: 'test override' }])];
  fs.writeFileSync(path.join(dir, 'triage_overrides.jsonl'), lines.map(o => JSON.stringify(o)).join('\n') + '\n');
  r = triage('astridwilde');
  assert.equal(r.unjudged, 0);
  const t = fs.readFileSync(path.join(dir, 'triage.jsonl'), 'utf8').trim().split('\n').map(l => JSON.parse(l));
  assert.deepEqual(t.map(x => x.id), posts.map(p => p.id), 'same order as posts.jsonl');
  assert.equal(t.find(x => x.id === pinned).keep, false);
  assert.match(t.find(x => x.id === pinned).reason, /^judged skip: /);
  const res = validate('astridwilde');
  assert.ok(res.find(x => x.name === 'triage.current').ok);
  // The map from the normalize test cites the pinned post, now a skip.
  assert.ok(!res.find(x => x.name === 'map.citations_kept').ok);
  fs.rmSync(path.join(dir, 'triage.jsonl')); fs.rmSync(path.join(dir, 'triage_overrides.jsonl'));
});

test('timelineOwnIds: own timeline entries only, never quoted posts; decides window coverage of a stopped run', async () => {
  const { timelineOwnIds } = await import('../tools/xmap/lib/net.mjs');
  const rd = fs.mkdtempSync(path.join(os.tmpdir(), 'xmap-cov-'));
  fs.mkdirSync(path.join(rd, 'net'));
  const body = fs.readFileSync(path.join(here, 'fixtures', 'net-UserOriginalsTimeline.json'));
  fs.writeFileSync(path.join(rd, 'net', '0001-UserOriginalsTimeline.json.gz'), zlib.gzipSync(body));
  const own = timelineOwnIds(rd, 'astridwilde');
  assert.ok(own.length > 0);
  // Quoted posts by other accounts appear in the response but are not timeline entries of this account.
  const all = [...body.toString().matchAll(/"rest_id":"(\d{18,20})"/g)].map(m => m[1]);
  assert.ok(new Set(all).size > new Set(own).size);
  assert.deepEqual(timelineOwnIds(rd, 'someoneelse'), []);
  // Search serves a repost as an "RT @author" row under the account's name: not an own post.
  const row = (id, extra) => ({ tweet_results: { result: { __typename: 'Tweet', rest_id: id, core: { user_results: { result: { core: { screen_name: 'someoneelse' }, legacy: { screen_name: 'someoneelse' } } } }, legacy: extra } } });
  fs.writeFileSync(path.join(rd, 'net', '0002-SearchTimeline.json.gz'), zlib.gzipSync(JSON.stringify([row('1796239871524409507', { full_text: 'RT @other: words' }), row('1796239871524409508', { full_text: 'my own words' })])));
  assert.deepEqual(timelineOwnIds(rd, 'someoneelse', 'search'), ['1796239871524409508']);
  fs.rmSync(path.join(rd, 'net', '0002-SearchTimeline.json.gz'));
  const dates = own.map(snowflakeDate);
  const oldest = new Date(Math.min(...dates));
  // A window starting after the oldest served post is covered; one starting before it is not.
  assert.ok(dates.some(d => d < new Date(oldest.getTime() + 864e5)));
  assert.ok(!dates.some(d => d < oldest));
});

test('triage first pass: endorsement or rejection of a quoted post goes to review (operator exception)', () => {
  const quoted = { handle: 'statusfailed', text: 'Prediction: within ~1 year, formal methods will produce a capability spike in AI-assisted coding.' };
  const q = (text, qt = quoted) => ({ kind: 'quote', text, links: [], cashtags: [], quoted: qt });
  for (const t of ['cosigned', "he's right", 'Unconditionally endorsed', 'absolutely unequivocally correct', 'tweets that will age well', '🎯', 'real btw', 'dead wrong', 'lol no'])
    assert.equal(firstPass(q(t)).decision, 'review', t);
  assert.match(firstPass(q('cosigned')).reason, /endorsement or rejection/);
  // Structural backstop: any quote of a post with text in 6 or fewer own words is judged, whatever the wording.
  for (const t of ['cry harder', 'Veritas agrees', 'slowly and then all at once', 'unreal', 'madness. this must be stopped'])
    assert.equal(firstPass(q(t)).decision, 'review', t);
  assert.match(firstPass(q('cry harder')).reason, /short quote \(2 words\)/);
  // Longer filler is still skipped automatically.
  assert.equal(firstPass(q('requesting more of this on the timeline, forever!!')).decision, 'skip');
  // An endorsement of a picture, or of a post X would not show, has nothing to endorse.
  assert.equal(firstPass(q("he's right", { handle: 'x', text: '' })).decision, 'skip');
  assert.equal(firstPass(q("he's right", { unavailable: true, notice: 'This post is unavailable.' })).decision, 'skip');
  assert.equal(firstPass({ kind: 'post', text: "he's right", links: [], cashtags: [], quoted: null }).decision, 'skip');
});

test('inline quotations on a cited line must be verbatim from a post cited on that line', async () => {
  const { inlineMisquotes } = await import('../tools/xmap/validate.mjs');
  const byId = new Map([
    ['1', { text: 'data and distribution are the only moats in software going forward', quoted: null }],
    ['2', { text: 'cosigned', quoted: { text: 'memory prices double by Q3' } }],
  ]);
  const ok = [
    'In 2026: "data and distribution are the only moats" [p:1].',
    '| Moats | \u201cthe only moats [...] going forward\u201d | [p:1] |',
    'It endorsed "memory prices double by Q3" [p:2], and wrote "data and distribution," [p:1].',
    'A line with "quotes" and no citation is not checked.',
    '> "anything" [p:1]',
  ].join('\n');
  assert.deepEqual(inlineMisquotes(ok, byId), []);
  const bad = inlineMisquotes('It called data "the last moat" [p:1].\nThe "steady" theme [p:2].', byId);
  assert.deepEqual(bad.map(b => b.fragment), ['the last moat', 'steady']);
});

test('read budget: signed-in reads of the last 24 hours, across accounts, including unfinished runs', async () => {
  const { budgetState } = await import('../tools/xmap/lib/budget.mjs');
  const root = path.join(tmp, 'accounts');
  const mk = (h, run, man, openRows) => {
    const rd = path.join(root, h, 'raw', run); fs.mkdirSync(rd, { recursive: true });
    if (man) fs.writeFileSync(path.join(rd, 'run.json'), JSON.stringify({ run_id: run, ...man }));
    if (openRows) fs.writeFileSync(path.join(rd, 'articles.jsonl'), Array.from({ length: openRows }, (_, i) => `{"id":"${i}"}`).join('\n') + '\n');
  };
  mk('budgeta', '20300102T100000Z', { auth: 'session', posts_captured: 2500 });
  mk('budgetb', '20300102T110000Z', { auth: 'session', posts_captured: 3000 });
  mk('budgetb', '20300102T113000Z', null, 700);                                   // killed before run.json
  mk('budgeta', '20300102T120000Z', { auth: 'none', posts_captured: 5 });         // signed-out reads are not the session's
  mk('budgeta', '20300101T090000Z', { auth: 'session', posts_captured: 9999 });   // older than 24 hours
  const s = budgetState(Date.parse('2030-01-02T12:30:00Z'));
  assert.equal(s.used, 6200);
  assert.equal(s.budget, 6000);
  assert.equal(s.remaining, 0);
  assert.equal(budgetState(Date.parse('2030-01-03T10:30:00Z')).used, 3700); // the 10:00 run has aged out
  for (const h of ['budgeta', 'budgetb']) fs.rmSync(path.join(root, h), { recursive: true });
});

test('search pacing: waits only when the last 15 minutes hold the allowed number of requests', async () => {
  const { searchWait } = await import('../tools/xmap/lib/pace.mjs');
  const min = 60000, now = 100 * min;
  assert.equal(searchWait([], now, 3), 0);
  assert.equal(searchWait([80, 90, 99].map(x => x * min), now, 3), 0); // the one from 20 minutes ago no longer counts
  assert.equal(searchWait([88, 90, 99].map(x => x * min), now, 3), 3 * min); // until the oldest of the three is 15 minutes old
  // Never more than the limit in any window, whatever the reading speed.
  const times = []; let t = 0;
  for (let i = 0; i < 200; i++) { t += 5000; t += searchWait(times, t); times.push(t); }
  for (const x of times) assert.ok(times.filter(y => y > x - 15 * min && y <= x).length <= 30);
});

test('capture refuses a signed-in run before the review gate is answered or once the read budget is spent', async () => {
  const { spawnSync } = await import('node:child_process');
  const run = h => spawnSync(process.execPath, [path.join(here, '../tools/xmap/capture.mjs'), h], { env: { ...process.env, XMAP_ROOT: tmp, X_AUTH_TOKEN: 'not-a-real-token' }, encoding: 'utf8' });
  const dir = path.join(tmp, 'accounts', 'gatetest');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'account.json'), JSON.stringify({ handle: 'gatetest', capture: { since: '2026-01-01' } }));
  let r = run('gatetest');
  assert.equal(r.status, 2);
  assert.match(r.stderr, /^gate_missing:/);
  assert.ok(!fs.existsSync(path.join(dir, 'raw')), 'no run directory, no browser');

  fs.writeFileSync(path.join(dir, 'account.json'), JSON.stringify({ handle: 'gatetest', gate: { confirmed: '2026-11-27' }, capture: { since: '2026-01-01' } }));
  const now = new Date(Date.now() - 3600e3).toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
  const spent = path.join(tmp, 'accounts', 'spender', 'raw', now);
  fs.mkdirSync(spent, { recursive: true });
  fs.writeFileSync(path.join(spent, 'run.json'), JSON.stringify({ run_id: now, auth: 'session', posts_captured: 6000 }));
  r = run('gatetest');
  assert.equal(r.status, 5);
  assert.match(r.stderr, /^read_budget: \d+ posts read in the last 24 hours, budget 6000/);
  assert.ok(!fs.existsSync(path.join(dir, 'raw')));
  fs.rmSync(path.join(tmp, 'accounts', 'spender'), { recursive: true }); fs.rmSync(dir, { recursive: true });
});

test('triage-sample is reproducible per seed; cited lists each cited post with the lines citing it', async () => {
  const { sample } = await import('../tools/xmap/sample.mjs');
  const { cited } = await import('../tools/xmap/cited.mjs');
  const dir = path.join(tmp, 'accounts', 'astridwilde'); // dataset and map from the tests above
  triage('astridwilde');
  const a = sample('astridwilde', 2, '1'), b = sample('astridwilde', 2, '1');
  assert.deepEqual(a.map(x => x.id), b.map(x => x.id));
  assert.ok(a.length > 0 && a.every(x => /^(keep|skip)\/(rule|judged)$/.test(x.stratum) && x.post && x.post.id === x.id));
  assert.ok(a.every(x => x.keep === x.stratum.startsWith('keep')));
  fs.rmSync(path.join(dir, 'triage.jsonl'));
  const c = cited('astridwilde');
  const pinned = c.find(x => x.id === '1926763616964899185');
  assert.equal(pinned.post.created_at.slice(0, 10), '2025-05-25');
  assert.ok(pinned.lines.length >= 9 && pinned.lines.every(l => l.text.includes('[p:1926763616964899185]')));
  assert.equal(c.find(x => x.id === '111').post, null, 'a citation with no captured post is shown as such');
  assert.deepEqual(cited('astridwilde', 'Themes').map(x => x.id), ['1926763616964899185']);
});

test('a clipped post gets the full text X served, only when it continues what the page showed', async () => {
  const { enrich } = await import('../tools/xmap/lib/net.mjs');
  const rec = (id, full_text, extra = {}) => ({ id, handle: 'h', urls: [], full_text, in_reply_to_id: null, in_reply_to: null, quoted_id: null, quoted: null, ...extra });
  const shown = 'My stack:\n\n1. Magnesium 400mg'; const full = shown + '\n\n2. Glycine 3g before bed';
  const row = { id: '1', handle: 'h', text: shown, truncated: true, links: [], replying_to: [], quoted: null };
  const q = rec('2', full + ' https://t.co/q', { urls: [{ url: 'https://t.co/q', expanded: 'https://twitter.com/x/status/9' }], quoted_id: '9' });
  let out = enrich({ ...row, quoted: { id: '2', handle: 'h', text: shown + ' x.com/x/status/9\u2026', links: [] } }, new Map([['1', rec('1', full, { quoted_id: '2', quoted: q })]]));
  assert.equal(out.text, full);
  assert.equal(out.truncated, false);
  // Quoted text that shows a link stub where it was clipped is completed too, without the link to its own quoted post.
  assert.equal(out.quoted.text, full);
  // Only a link was clipped: nothing but the link is missing, and the text counts as complete.
  out = enrich(row, new Map([['1', rec('1', shown + ' https://t.co/a', { urls: [{ url: 'https://t.co/a', expanded: 'https://a.com' }] })]]));
  assert.equal(out.truncated, false);
  assert.ok(out.text.endsWith('https://a.com'));
  // A different text, or none, leaves the row clipped for data.full_text to report.
  for (const t of ['Something else entirely, and longer than what was shown on the page', null]) {
    out = enrich(row, new Map([['1', rec('1', t)]]));
    assert.equal(out.text, shown); assert.equal(out.truncated, true);
  }
});

test('coverage chains runs newest-first, ignores the pinned post, finds a gap, and sets the incremental since', async () => {
  const { coverage, incrementalSince, gaps, awaitsReread } = await import('../tools/xmap/lib/coverage.mjs');
  const { spawnSync } = await import('node:child_process');
  const h = 'covtest'; const dir = path.join(tmp, 'accounts', h);
  const idAt = iso => ((BigInt(Date.parse(iso)) - 1288834974657n) << 22n).toString();
  const mk = (runId, since, stop, dates, auth = 'session') => {
    const rd = path.join(dir, 'raw', runId); fs.mkdirSync(rd, { recursive: true });
    fs.writeFileSync(path.join(rd, 'articles.jsonl.gz'), zlib.gzipSync(dates.map((d, i) => JSON.stringify({ run_id: runId, surface: 'posts', seq: i, id: idAt(d), handle: h })).join('\n')));
    const started = runId.replace(/^(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)Z$/, '$1-$2-$3T$4:$5:$6.000Z');
    fs.writeFileSync(path.join(rd, 'run.json'), JSON.stringify({ run_id: runId, auth, since, started_at: started, surfaces: [{ surface: 'posts', stop_reason: stop }] }));
  };
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'account.json'), JSON.stringify({ handle: h, gate: { confirmed: '2026-11-27' }, capture: { since: '2026-08-29' } }));
  const run = args => spawnSync(process.execPath, [path.join(here, '../tools/xmap/capture.mjs'), h, ...args], { env: { ...process.env, XMAP_ROOT: tmp, X_AUTH_TOKEN: 'not-a-real-token' }, encoding: 'utf8' });

  let r = run(['--incremental']);
  assert.equal(r.status, 2);
  assert.match(r.stderr, /^incremental: .* no stored signed-in run/);
  assert.equal(run(['--incremental', '--since', '2026-01-01']).status, 2);

  const pinned = '2025-05-25T10:00:00Z';
  mk('20261127T100000Z', '2026-08-29', 'reached_since', [pinned, '2026-11-27T08:00:00Z', '2026-09-01T00:00:00Z', '2026-08-28T00:00:00Z']);
  mk('20261127T090000Z', '2026-08-29', 'signin_wall', [pinned, '2026-11-26T08:00:00Z'], 'none'); // signed-out: not counted
  let c = coverage(h);
  assert.equal(c.runs, 1);
  assert.ok(c.contiguous);
  assert.equal(incrementalSince(c), '2026-11-26');

  // A daily incremental run that reached its since joins the chain.
  mk('20261202T080000Z', '2026-11-26', 'reached_since', [pinned, '2026-12-01T20:00:00Z', '2026-11-25T00:00:00Z']);
  c = coverage(h);
  assert.ok(c.contiguous);
  assert.equal(c.through, '2026-12-02T08:00:00.000Z');
  assert.equal(incrementalSince(c), '2026-12-01');

  // A run stopped by the read budget three days later, before reaching what is stored: the pinned post (served first,
  // older than the next row) does not count as depth, so the days in between are a gap, and the next incremental
  // since goes back to the end of the contiguous stretch to read them.
  mk('20261205T080000Z', '2026-12-01', 'read_budget', [pinned, '2026-12-05T07:00:00Z', '2026-12-04T23:00:00Z', '2026-12-04T22:00:00Z']);
  c = coverage(h);
  assert.ok(!c.contiguous);
  assert.equal(c.gap.next_run, '20261205T080000Z');
  assert.equal(c.gap.after, '2026-12-02T08:00:00.000Z');
  assert.equal(incrementalSince(c), '2026-12-01');

  // A month read to its end on the search page closes a hole; one that stopped early does not.
  const sd = path.join(dir, 'raw', '20261205T100000Z'); fs.mkdirSync(sd);
  const search = (stop_reason, new_posts = 40, only) => fs.writeFileSync(path.join(sd, 'run.json'), JSON.stringify({ run_id: '20261205T100000Z', auth: 'session', surfaces: [{ surface: 'search', since: '2026-12-01', until: '2026-12-06', new_posts, stop_reason, only }] }));
  search('server_error'); assert.ok(!coverage(h).contiguous);
  // The day the stopped run only partly read belongs to the gap.
  assert.deepEqual(gaps(h), [{ since: '2026-12-02', until: '2026-12-06' }]);
  // A reply X served inside an unread stretch waits for the next batch; a post, a reply outside it, or the same reply
  // once the stretch is read, is missing.
  const reply = { in_reply_to_id: '1' }, served = idAt('2026-12-03T00:00:00Z');
  assert.ok(awaitsReread(served, reply, gaps(h)));
  assert.ok(!awaitsReread(served, { in_reply_to_id: null }, gaps(h)));
  assert.ok(awaitsReread(served, { in_reply_to_id: null, conversation_id: '1' }, gaps(h))); // the answered post was deleted
  assert.ok(!awaitsReread(served, { in_reply_to_id: null, conversation_id: served }, gaps(h)));
  assert.ok(!awaitsReread(served, undefined, gaps(h)));
  assert.ok(!awaitsReread(idAt('2026-12-06T00:00:00Z'), reply, gaps(h)));
  assert.ok(!awaitsReread(served, reply, []));
  assert.deepEqual(gaps(h, 'posts', '2026-08-20'), [{ since: '2026-08-20', until: '2026-08-29' }, { since: '2026-12-02', until: '2026-12-06' }]);
  search('end_of_timeline', 0); assert.ok(!coverage(h).contiguous); // an empty answer is not a read
  search('end_of_timeline', 40, 'replies'); assert.ok(!coverage(h).contiguous); // replies only: says nothing about posts
  search('end_of_timeline'); assert.ok(coverage(h).contiguous);
  assert.deepEqual(gaps(h), []);
  fs.rmSync(sd, { recursive: true });
  assert.equal(run(['--search', '2026-12-01..2026-12-06']).status, 2); // not allowed for this account

  // Once a run reads back past the gap, the chain is whole again.
  mk('20261206T080000Z', '2026-12-01', 'reached_since', [pinned, '2026-12-06T07:00:00Z', '2026-11-30T23:00:00Z']);
  c = coverage(h);
  assert.ok(c.contiguous);
  assert.equal(c.connected, 4);

  // A run stored as end_of_timeline whose last timeline response was an error did not reach the end: it covers only
  // what it read. The same run with a served last page did.
  fs.rmSync(path.join(dir, 'raw'), { recursive: true });
  mk('20261207T080000Z', '2026-08-29', 'end_of_timeline', [pinned, '2026-12-07T07:00:00Z', '2026-10-01T00:00:00Z']);
  assert.ok(coverage(h).contiguous);
  const net = path.join(dir, 'raw', '20261207T080000Z', 'net'); fs.mkdirSync(net);
  const page = j => zlib.gzipSync(JSON.stringify(j));
  fs.writeFileSync(path.join(net, '0001-UserOriginalsTimeline.json.gz'), page({ data: {} }));
  assert.ok(coverage(h).contiguous);
  fs.writeFileSync(path.join(net, '0002-UserOriginalsTimeline.json.gz'), page({ data: {}, errors: [{ name: 'DependencyError' }] }));
  assert.ok(!coverage(h).contiguous);
  fs.rmSync(dir, { recursive: true });
});

test('replies tab: the answered post is context, not a post; its window is judged on its own', async () => {
  const { normalize } = await import('../tools/xmap/normalize.mjs');
  const { coverage } = await import('../tools/xmap/lib/coverage.mjs');
  const { EXTRACTOR_VERSION } = await import('../tools/xmap/lib/reparse.mjs').then(async m => ({ EXTRACTOR_VERSION: m.EXTRACTOR_VERSION || fs.readFileSync(path.join(here, '../tools/xmap/extract.js'), 'utf8').match(/EXTRACTOR_VERSION = '([^']+)'/)[1] }));
  const h = 'reptest'; const dir = path.join(tmp, 'accounts', h);
  const idAt = iso => ((BigInt(Date.parse(iso)) - 1288834974657n) << 22n).toString();
  const [old, ask, ans, ask2, ans2] = ['2024-02-01T00:00:00Z', '2026-12-10T08:00:00Z', '2026-12-10T09:00:00Z', '2026-11-01T08:00:00Z', '2026-11-01T09:00:00Z'].map(idAt);
  const run = '20261220T080000Z', rd = path.join(dir, 'raw', run);
  fs.mkdirSync(path.join(rd, 'net'), { recursive: true });
  const row = (seq, id, handle, text) => JSON.stringify({ run_id: run, surface: 'replies', seq, id, handle, name: handle, text, extractor_version: EXTRACTOR_VERSION, captured_at: '2026-12-20T08:00:00Z', context: '', links: [], media: [], replying_to: [], metrics_label: '', quoted: null });
  // One conversation opens with the account's own post of 2024: depth is not measured from it.
  fs.writeFileSync(path.join(rd, 'articles.jsonl.gz'), zlib.gzipSync([row(0, old, h, 'old own post'), row(1, ask, 'asker', 'Morning or night for magnesium?'), row(2, ans, h, 'Night'), row(3, ask2, 'other', 'With food?'), row(4, ans2, h, 'Yes')].join('\n')));
  const tw = (id, sn, to, toSn) => ({ tweet_results: { result: { __typename: 'Tweet', rest_id: id, core: { user_results: { result: { core: { screen_name: sn } } } }, legacy: { in_reply_to_status_id_str: to, in_reply_to_screen_name: toSn } } } });
  fs.writeFileSync(path.join(rd, 'net', '0001-UserRepliesTimeline.json.gz'), zlib.gzipSync(JSON.stringify({ data: [tw(old, h), tw(ask, 'asker'), tw(ans, h, ask, 'asker'), tw(ask2, 'other'), tw(ans2, h, ask2, 'other')] })));
  fs.writeFileSync(path.join(rd, 'run.json'), JSON.stringify({ run_id: run, auth: 'session', status: 'ok', since: '2024-01-01', started_at: '2026-12-20T08:00:00Z', surfaces: [{ surface: 'replies', stop_reason: 'server_error' }] }));
  const acct = replies_since => fs.writeFileSync(path.join(dir, 'account.json'), JSON.stringify({ handle: h, capture: { since: '2024-01-01', replies_since } }));
  acct();
  await normalize(h);
  const posts = fs.readFileSync(path.join(dir, 'posts.jsonl'), 'utf8').trim().split('\n').map(l => JSON.parse(l));
  assert.deepEqual(posts.map(p => [p.id, p.kind]), [[ans, 'reply'], [ans2, 'reply'], [old, 'post']]);
  assert.deepEqual(posts[0].parent, { id: ask, handle: 'asker', text: 'Morning or night for magnesium?', url: `https://x.com/asker/status/${ask}` });
  assert.equal(firstPass(posts[0]).decision, 'review'); // a one-word answer is judged with its question
  assert.ok(!('parent' in posts[2]));
  assert.equal(coverage(h).runs, 0); // no posts surface was read
  assert.ok(!coverage(h, 'replies').contiguous);
  acct('2026-12-15');
  assert.ok(coverage(h, 'replies').contiguous);

  // A replies-only query that came back empty is a gap; empty in a second run too, over days without a stored post or
  // quote, it found silent days. Over days the account did post in, it stays a gap however often it is empty.
  acct();
  const { gaps } = await import('../tools/xmap/lib/coverage.mjs');
  const emptyRun = (id, since, until) => { const d = path.join(dir, 'raw', id); fs.mkdirSync(d, { recursive: true }); fs.writeFileSync(path.join(d, 'run.json'), JSON.stringify({ run_id: id, auth: 'session', status: 'ok', started_at: '2026-12-20T09:00:00Z', surfaces: [{ surface: 'search', only: 'replies', since, until, stop_reason: 'empty_search', new_posts: 0 }] })); };
  const silent = d => gaps(h, 'replies', d).some(g => g.since === d);
  emptyRun('20261220T090000Z', '2024-01-20', '2024-01-25');
  assert.ok(silent('2024-01-20'));
  emptyRun('20261221T090000Z', '2024-01-20', '2024-01-25');
  assert.ok(!silent('2024-01-20'));
  emptyRun('20261220T091000Z', '2024-01-30', '2024-02-04'); emptyRun('20261221T091000Z', '2024-01-30', '2024-02-04');
  assert.ok(silent('2024-01-30')); // the account's own post of 1 February
  fs.rmSync(dir, { recursive: true });
});

test('validate --data reports a map behind the data as map.lag, only for a map of an earlier state of this dataset', async () => {
  const dir = path.join(tmp, 'accounts', 'astridwilde');
  const md = fs.readFileSync(path.join(dir, 'map.md'), 'utf8');
  const s = JSON.parse(fs.readFileSync(path.join(dir, 'stats.json'), 'utf8'));
  // The map from the pipeline test, stamped one post behind the dataset at a stored run.
  fs.writeFileSync(path.join(dir, 'map.md'), md.replace(/<!-- xmap:[^>]*-->/, `<!-- xmap: posts=${s.posts_total - 1} run=${s.runs[0].run_id} -->`));
  const names = res => res.filter(x => !x.ok).map(x => x.name);
  assert.ok(names(validate('astridwilde', { requireMap: true })).includes('map.dataset_stamp_current'));
  let res = validate('astridwilde', { data: true });
  assert.ok(res.find(x => x.name === 'map.lag').ok);
  assert.ok(!res.some(x => x.name === 'map.dataset_stamp_current'));
  // A stamp naming a run that is not stored is not an earlier state of this dataset.
  fs.writeFileSync(path.join(dir, 'map.md'), md.replace(/<!-- xmap:[^>]*-->/, '<!-- xmap: posts=1 run=20990101T000000Z -->'));
  assert.ok(!validate('astridwilde', { data: true }).find(x => x.name === 'map.lag').ok);
  fs.writeFileSync(path.join(dir, 'map.md'), md);
});

test('map markdown renders the map contract: sections, nested lists, quotes, tables, escaped text, linked citations', async () => {
  const { renderMarkdown, mapSections } = await import('../tools/xmap/lib/markdown.mjs');
  const cite = id => `<a data-id="${id}">${id}</a>`;
  const html = renderMarkdown([
    '1. **Theme one.** Intro [p:111].',
    '',
    '   Continuation with `code` and *italic*.',
    '   - nested "quote" <script>x</script> [p:222]',
    '',
    '> "verbatim" [p:333]',
    '',
    '| Date | Statement |',
    '|---|---|',
    '| 2026-01-01 | says [p:444] |',
  ].join('\n'), cite).replace(/\n/g, '');
  assert.match(html, /<ol><li><strong>Theme one\.<\/strong> Intro <a data-id="111">111<\/a>\./);
  assert.match(html, /<p>Continuation with <code>code<\/code> and <em>italic<\/em>\.<\/p>/);
  assert.match(html, /<ul><li>nested &quot;quote&quot; &lt;script&gt;x&lt;\/script&gt; <a data-id="222">/);
  assert.match(html, /<blockquote><p>&quot;verbatim&quot; <a data-id="333">333<\/a><\/p><\/blockquote>/);
  assert.match(html, /<th>Date<\/th><th>Statement<\/th>.*<td>says <a data-id="444">/s);
  assert.ok(!html.includes('<script>'));
  const secs = mapSections('# T\n<!-- xmap: posts=1 run=x -->\n\n## Identity\n\nA [p:1].\n\n## Coverage\n\nB.\n', cite);
  assert.deepEqual(secs.map(s => s.title), ['Identity', 'Coverage']);
});

test('dashboard builds from the account files, deterministically, with every map citation linked', async () => {
  const { buildDashboard } = await import('../tools/xmap/dashboard.mjs');
  const a1 = buildDashboard(tmp), a2 = buildDashboard(tmp);
  assert.equal(a1.html, a2.html);
  const acct = a1.data.accounts.find(a => a.handle === 'astridwilde');
  assert.ok(acct, 'the pipeline-test account is on the dashboard');
  const posts = fs.readFileSync(path.join(tmp, 'accounts', 'astridwilde', 'posts.jsonl'), 'utf8').trim().split('\n').map(JSON.parse);
  assert.equal(acct.totals.posts, posts.length);
  assert.equal(acct.monthly.reduce((n, m) => n + m.post + m.quote + m.reply + m.repost, 0), posts.length);
  const md = fs.readFileSync(path.join(tmp, 'accounts', 'astridwilde', 'map.md'), 'utf8');
  const cited = new Set([...md.matchAll(/\[p:(\d+)\]/g)].map(m => m[1]));
  const linked = new Set(acct.map.sections.flatMap(s => [...s.html.matchAll(/data-id="(\d+)"/g)].map(m => m[1])));
  assert.deepEqual([...linked].sort(), [...cited].sort());
  assert.ok(!a1.html.split('const DATA = ')[1].split('\n')[0].includes('</'), 'embedded data cannot close the script tag');
});

test('protocol ledger: quotes, numbers, named items, routine backing and map coverage are checked against the posts', async () => {
  const { checkProtocols, protocolView } = await import('../tools/xmap/lib/protocols.mjs');
  const idAt = iso => ((BigInt(Date.parse(iso)) - 1288834974657n) << 22n).toString();
  const mk = (iso, text, extra = {}) => ({ id: idAt(iso), created_at: iso, author: 'x', kind: 'post', text, ...extra });
  const posts = [mk('2026-12-20T00:00:00.000Z', 'More zinc today'), mk('2026-12-01T00:00:00.000Z', 'Off zinc for 2 weeks'), mk('2026-11-01T00:00:00.000Z', 'Now 30mg zinc before bed'),
    mk('2026-01-01T00:00:00.000Z', 'I take 15mg zinc at night'), mk('2025-06-01T00:00:00.000Z', 'Works.', { quoted: { handle: 'y', text: '50mg zinc daily' } })];
  const [fresh, off, up, first, end] = posts.map(p => p.id), byId = new Map(posts.map(p => [p.id, p]));
  const ledger = () => ({ read_through: off, groups: [{ id: 's', name: 'S' }], goals: ['Immunity'], items: [{ id: 'zinc', name: 'Zinc', group: 's', match: '\\bzinc\\b' }],
    entries: [
      { posts: [first], who: 'own', kind: 'use', items: [{ item: 'zinc', dose: '15mg', timing: 'at night' }], quote: 'I take 15mg zinc' },
      { posts: [up], who: 'own', kind: 'use', items: [{ item: 'zinc', dose: '30mg', timing: 'before bed' }], quote: '30mg zinc before bed' },
      { posts: [off], who: 'own', kind: 'break', items: [{ item: 'zinc', duration: '2 weeks' }], quote: 'Off zinc for 2 weeks' },
      { posts: [end], who: 'endorses', kind: 'rule', by: 'y', goal: 'Immunity', items: [{ item: 'zinc', dose: '50mg' }], quote: 'Works.' }],
    routines: [{ id: 'day', name: 'Day', lead: 'One post.', slots: [{ name: 'Night', sky: 'night', steps: [{ item: 'zinc', text: '30mg', posts: [up] }] }] }] });
  const md = `### Regimens he reports using\n- a [p:${first}] [p:${up}]\n\n### Views that changed\n- b [p:${fresh}]\n`;
  const fails = (L, m = md, kept = new Set(byId.keys())) => checkProtocols(L, byId, kept, m).filter(r => !r.ok).map(r => r.name);
  assert.deepEqual(fails(ledger()), []);
  const broken = (f, m, kept) => { const L = ledger(); f(L); return fails(L, m, kept); };
  assert.deepEqual(broken(L => { L.entries[0].quote = 'I take 15mg of zinc'; }), ['protocols.quotes_verbatim']);
  assert.deepEqual(broken(L => { L.entries[0].items[0].dose = '20mg'; }), ['protocols.numbers_in_post']);
  assert.deepEqual(broken(L => { L.entries[3].who = 'advises'; }), ['protocols.numbers_in_post', 'protocols.items_named']); // the quoted author's dose is not his
  assert.deepEqual(broken(L => { L.routines[0].slots[0].steps[0].posts = [fresh]; }), ['protocols.numbers_in_post', 'protocols.routines_backed']);
  assert.deepEqual(broken(() => {}, md, new Set([up, off, end])), ['protocols.posts_kept']);
  assert.deepEqual(broken(() => {}, `### Regimens he recommends\n- c [p:${fresh}]\n`), ['protocols.covers_map']);
  const v = protocolView(ledger(), posts, () => true, posts[0].created_at), z = v.items[0];
  assert.deepEqual([z.status, z.dose.v, z.own, z.advice, z.mentions], ['break', '30mg', 3, 1, 4]);
  assert.equal(v.entries.find(e => e.posts[0] === up).items[0].was, '15mg');
  assert.deepEqual(v.unfiled.map(p => p.id), [fresh]); // newer than read_through: shown as not filed
  const mixed = ledger(); mixed.entries = [{ ...mixed.entries[0], posts: [first, up, end] }]; mixed.routines = [];
  assert.equal(protocolView(mixed, posts, () => true, posts[0].created_at).items[0].last, '2026-11-01'); // the newest post dates an entry, whatever the order of its ids
});

test('the committed dashboard is current with the committed account files (rebuild: bin/xmap dashboard)', async () => {
  const { buildDashboard } = await import('../tools/xmap/dashboard.mjs');
  const repo = path.resolve(here, '..');
  const committed = path.join(repo, 'dashboard', 'index.html');
  if (!fs.existsSync(path.join(repo, 'accounts'))) return;
  assert.ok(fs.existsSync(committed), 'dashboard/index.html is missing: run bin/xmap dashboard');
  assert.ok(fs.readFileSync(committed, 'utf8') === buildDashboard(repo).html, 'dashboard/index.html is stale: run bin/xmap dashboard and commit it');
});

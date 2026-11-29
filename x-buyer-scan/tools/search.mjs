#!/usr/bin/env node
// x-buyer-scan search: read one X search ("Latest" tab) in the operator's signed-in browser session at reading
// pace, the way a person would type the query and scroll. Same conduct as tools/xmap/capture.mjs: stock headed
// Chromium, the auth_token cookie only in the browser's cookie jar, no stealth, stop on any challenge or block,
// and every post served counts against the repository-wide daily read budget (xmap.json).
//
//   node x-buyer-scan/tools/search.mjs <query_id> "<web search query>" [--max 300] [--since 2026-01-01] [--max-minutes 15]
//
// Writes x-buyer-scan/raw/search/<run_id>/{run.json,articles.jsonl.gz,net/*SearchTimeline.json.gz} and appends one
// line to x-buyer-scan/logs/calls.log. Exit codes as capture: 0 ok, 2 usage, 3 auth failed, 4 blocked, 5 budget spent.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { createRequire } from 'node:module';
import { ROOT, writeJson, snowflakeDate, parseArgs } from '../../tools/xmap/lib/util.mjs';
import { budgetState } from '../../tools/xmap/lib/budget.mjs';

const require = createRequire(import.meta.url);
const args = parseArgs(process.argv.slice(2));
const [qid, query] = args._;
if (!qid || !query || !/^[A-Za-z0-9_-]{1,40}$/.test(qid)) { console.error('usage: search.mjs <query_id> "<query>" [--max N] [--since YYYY-MM-DD]'); process.exit(2); }
const W = path.join(ROOT, 'x-buyer-scan');
const sinceStr = args.since || '2026-01-01';
const since = new Date(sinceStr + 'T00:00:00Z');
const maxPosts = Number(args.max || 300);
const maxMinutes = Number(args['max-minutes'] || 15);

const token = process.env.X_AUTH_TOKEN || '';
const callLog = path.join(W, 'logs', 'calls.log');
fs.mkdirSync(path.dirname(callLog), { recursive: true });
const logCall = o => fs.appendFileSync(callLog, JSON.stringify({ at: new Date().toISOString(), ...o }) + '\n');
if (!token) { logCall({ qid, surface: 'x.com/search', query, status: 'auth_failed', count: 0 }); console.error('auth_failed: X_AUTH_TOKEN is not set'); process.exit(3); }
const b0 = budgetState();
const readsLeft = b0.remaining;
if (readsLeft <= 0) { logCall({ qid, surface: 'x.com/search', query, status: 'read_budget', count: 0 }); console.error(`read_budget: ${b0.used}/${b0.budget} used in 24h`); process.exit(5); }

const runId = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
const runDir = path.join(W, 'raw', 'search', runId);
fs.mkdirSync(path.join(runDir, 'net'), { recursive: true });
const rawFile = path.join(runDir, 'articles.jsonl');
const extractSrc = fs.readFileSync(path.join(ROOT, 'tools/xmap/extract.js'), 'utf8');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const jitter = (lo, hi) => lo + Math.random() * (hi - lo);
const log = (...a) => console.log(`[search ${new Date().toISOString().slice(11, 19)}]`, ...a);

const { chromium } = require('playwright');
const browser = await chromium.launch({ channel: 'chromium', headless: false });
const context = await browser.newContext({ viewport: { width: 1280, height: 1400 }, locale: 'en-US' });
const base = { domain: '.x.com', path: '/', secure: true, sameSite: 'None' };
const cookies = [{ name: 'auth_token', value: token, httpOnly: true, ...base }];
if (process.env.X_CT0) cookies.push({ name: 'ct0', value: process.env.X_CT0, httpOnly: false, ...base });
await context.addCookies(cookies);
const page = await context.newPage();

// Passive record of the search results the page itself requested. Only SearchTimeline is stored: everything else
// the signed-in page loads (home feed, sidebars, account data) belongs to the operator's session.
let netN = 0, apiPosts = 0, searchError = null;
page.on('response', async r => {
  try {
    const u = new URL(r.url());
    if (!/(^|\.)x\.com$/.test(u.hostname) || !/graphql/.test(u.pathname)) return;
    const op = u.pathname.split('/').pop();
    if (op !== 'SearchTimeline') return;
    const body = await r.body();
    try {
      const j = JSON.parse(body.toString('utf8'));
      searchError = j.errors && j.errors.length ? `${j.errors[0].name || ''} ${j.errors[0].message || ''}`.trim() : null;
      apiPosts += (body.toString('utf8').match(/"__typename":"TimelineTweet"/g) || []).length;
    } catch { /* not JSON */ }
    fs.writeFileSync(path.join(runDir, 'net', `${String(netN++).padStart(4, '0')}-SearchTimeline.json.gz`), zlib.gzipSync(body));
  } catch { /* body unavailable */ }
});

const url = `https://x.com/search?q=${encodeURIComponent(query)}&src=typed_query&f=live`;
const manifest = {
  run_id: runId, qid, query, url, since: sinceStr, max_posts: maxPosts, started_at: new Date().toISOString(), ended_at: null,
  auth: 'none', browser: `chromium ${browser.version()} headed`, read_budget_left_at_start: readsLeft,
  steps: 0, posts_captured: 0, oldest: null, newest: null, status: 'running', stop_reason: '', stop_detail: '',
};
const finish = async (status, reason, detail, code) => {
  Object.assign(manifest, { status, stop_reason: reason, stop_detail: detail || '', ended_at: new Date().toISOString(), net_responses: netN, api_timeline_tweets: apiPosts });
  if (fs.existsSync(rawFile)) { fs.writeFileSync(rawFile + '.gz', zlib.gzipSync(fs.readFileSync(rawFile))); fs.unlinkSync(rawFile); }
  writeJson(path.join(runDir, 'run.json'), manifest);
  logCall({ qid, surface: 'x.com/search?f=live (signed-in browser)', query, status: `${status}:${reason}`, count: manifest.posts_captured, oldest: manifest.oldest, run: path.relative(W, runDir) });
  await browser.close();
  log(`qid=${qid} status=${status} stop=${reason} posts=${manifest.posts_captured} oldest=${manifest.oldest} ${detail || ''}`);
  process.exit(code);
};
const snap = () => page.evaluate(extractSrc);
const blockedBy = s => (s.login_flow ? 'login_flow' : s.challenge ? 'challenge' : s.rate_limited ? 'rate_limited' : '');

try {
  await page.goto('https://x.com/home', { waitUntil: 'domcontentloaded', timeout: 60000 });
  await sleep(jitter(4000, 6000));
  const s0 = await snap();
  if (new URL(page.url()).pathname !== '/home' || s0.signals.login_flow || s0.signals.signin_wall)
    await finish('auth_failed', 'session_rejected', `landed on ${new URL(page.url()).pathname}`, 3);
  manifest.auth = 'session';
  await sleep(jitter(1500, 3000));
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForSelector('article', { timeout: 30000 }).catch(() => {});
  await sleep(jitter(2500, 4500));
  const seen = new Set(); const dates = []; let seq = 0, stale = 0;
  const deadline = Date.now() + maxMinutes * 60000;
  for (;;) {
    const s = await snap(); manifest.steps++;
    const b = blockedBy(s.signals);
    if (b) await finish('blocked', `blocked:${b}`, '', 4);
    let fresh = 0;
    for (const p of s.posts) {
      if (seen.has(p.id)) continue;
      seen.add(p.id); fresh++;
      const d = snowflakeDate(p.id); if (d) dates.push(d);
      const { raw_html, ...row } = p;
      fs.appendFileSync(rawFile, JSON.stringify({ run_id: runId, qid, seq: seq++, captured_at: new Date().toISOString(), page_url: s.url, extractor_version: s.extractor_version, ...row }) + '\n');
    }
    manifest.posts_captured = seen.size;
    if (dates.length) { manifest.oldest = new Date(Math.min(...dates)).toISOString(); manifest.newest = new Date(Math.max(...dates)).toISOString(); }
    stale = fresh ? 0 : stale + 1;
    if (dates.length >= 5 && dates.slice(-5).every(d => d < since)) { manifest.stop_reason = 'reached_since'; break; }
    if (seen.size >= readsLeft) { await finish('ok', 'read_budget', '', 0); }
    if (seen.size >= maxPosts) { manifest.stop_reason = 'max_posts'; break; }
    if (Date.now() > deadline) { manifest.stop_reason = 'max_minutes'; break; }
    if (stale >= 6) {
      const empty = !seen.size && await page.getByText(/No results for/i).count().catch(() => 0);
      manifest.stop_reason = empty ? 'no_results' : searchError ? 'server_error' : 'end_of_results';
      if (searchError) manifest.stop_detail = searchError;
      break;
    }
    await page.mouse.wheel(0, Math.round(jitter(900, 1300)));
    await sleep(jitter(1800, 4200));
    if (manifest.steps % 25 === 0) await sleep(jitter(8000, 15000));
  }
  await finish('ok', manifest.stop_reason || 'end_of_results', manifest.stop_detail, 0);
} catch (e) {
  await finish('error', 'error', String(e && e.message || e).split('\n')[0], 1);
}

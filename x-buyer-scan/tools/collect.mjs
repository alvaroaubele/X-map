#!/usr/bin/env node
// Flatten every stored SearchTimeline response under x-buyer-scan/raw/search/ into one row per post (deduped by id,
// all query ids that returned it kept), with the author's profile as the same response records it.
//   node x-buyer-scan/tools/collect.mjs  -> x-buyer-scan/work/posts.jsonl, work/coverage.json
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { ROOT, snowflakeDate } from '../../tools/xmap/lib/util.mjs';

const W = path.join(ROOT, 'x-buyer-scan');
const RAW = path.join(W, 'raw', 'search');
const tweetOf = o => (o && o.__typename === 'TweetWithVisibilityResults' ? o.tweet : o);
const posts = new Map(); const coverage = [];
const expand = (s, urls) => (urls || []).reduce((a, u) => (u.url && u.expanded_url ? a.split(u.url).join(u.expanded_url) : a), s || '');

for (const run of fs.existsSync(RAW) ? fs.readdirSync(RAW).sort() : []) {
  if (!fs.existsSync(path.join(RAW, run, 'run.json'))) continue; // still running
  const man = JSON.parse(fs.readFileSync(path.join(RAW, run, 'run.json'), 'utf8'));
  const ids = new Set();
  const walk = (o, top) => {
    if (Array.isArray(o)) { o.forEach(v => walk(v, top)); return; }
    if (!o || typeof o !== 'object') return;
    for (const [k, v] of Object.entries(o)) {
      if (k === 'tweet_results' && v && v.result && top) {
        const t = tweetOf(v.result);
        if (t && t.__typename === 'Tweet' && t.legacy) take(t);
      }
      if (k !== 'quoted_status_result' && k !== 'retweeted_status_result') walk(v, top);
    }
  };
  const take = t => {
    const L = t.legacy, u = (t.core && t.core.user_results && t.core.user_results.result) || {};
    const bio = u.profile_bio || {};
    const note = t.note_tweet && t.note_tweet.note_tweet_results && t.note_tweet.note_tweet_results.result;
    const urls = [...((L.entities && L.entities.urls) || []), ...((note && note.entity_set && note.entity_set.urls) || [])];
    const handle = (u.core && u.core.screen_name) || '';
    ids.add(t.rest_id);
    const prev = posts.get(t.rest_id);
    const row = prev || {
      id: t.rest_id, url: `https://x.com/${handle}/status/${t.rest_id}`, created_at: (snowflakeDate(t.rest_id) || new Date(L.created_at)).toISOString(),
      lang: L.lang, text: expand((note && note.text) || L.full_text, urls),
      is_reply: !!L.in_reply_to_status_id_str, is_quote: !!L.is_quote_status,
      links: urls.map(x => x.expanded_url).filter(Boolean),
      metrics: { likes: L.favorite_count, reposts: L.retweet_count, replies: L.reply_count, quotes: L.quote_count, bookmarks: L.bookmark_count, views: t.views && t.views.count ? Number(t.views.count) : null },
      author: {
        id: u.rest_id || L.user_id_str, handle, name: (u.core && u.core.name) || '',
        bio: expand(bio.description || '', bio.entities && bio.entities.description && bio.entities.description.urls),
        location: (u.location && u.location.location) || '',
        website: (((u.website && u.website.url) ? u.website.url : '') || ((bio.entities && bio.entities.url && bio.entities.url.urls || [])[0] || {}).expanded_url || ''),
        followers: u.relationship_counts ? u.relationship_counts.followers : null,
        verified: !!u.is_blue_verified,
        affiliation: (u.affiliates_highlighted_label && u.affiliates_highlighted_label.label && u.affiliates_highlighted_label.label.description) || '',
        org_account: !!(u.verification && u.verification.verified_type === 'Business') || (u.verification_info && u.verification_info.is_identity_verified === false && false),
        verified_type: (u.verification && u.verification.verified_type) || u.verified_type || '',
      },
      qids: [],
    };
    if (!row.qids.includes(man.qid)) row.qids.push(man.qid);
    posts.set(t.rest_id, row);
  };
  for (const f of fs.readdirSync(path.join(RAW, run, 'net')).sort()) {
    try { walk(JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(RAW, run, 'net', f))).toString('utf8')), true); } catch { /* skip */ }
  }
  coverage.push({ run, qid: man.qid, query: man.query, url: man.url, status: man.status, stop_reason: man.stop_reason, dom_posts: man.posts_captured, api_posts: ids.size, oldest: man.oldest, newest: man.newest, started_at: man.started_at, ended_at: man.ended_at });
}
fs.mkdirSync(path.join(W, 'work'), { recursive: true });
const rows = [...posts.values()].sort((a, b) => (a.created_at < b.created_at ? 1 : -1));
fs.writeFileSync(path.join(W, 'work', 'posts.jsonl'), rows.map(r => JSON.stringify(r)).join('\n') + '\n');
fs.writeFileSync(path.join(W, 'work', 'coverage.json'), JSON.stringify(coverage, null, 2) + '\n');
console.log(`runs=${coverage.length} posts=${rows.length} authors=${new Set(rows.map(r => r.author.handle)).size}`);
for (const c of coverage) console.log(`  ${c.qid} ${c.status}:${c.stop_reason} dom=${c.dom_posts} api=${c.api_posts} ${(c.oldest || '').slice(0, 10)}..${(c.newest || '').slice(0, 10)}`);

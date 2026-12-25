// Facts the signed-in DOM does not carry, read from the GraphQL responses the profile page itself requested
// (stored passively by capture under raw/<run>/net/). The DOM stays the primary record; these only fill gaps:
//   - the quoted post's id (a signed-in quote card has no permalink),
//   - the expanded target of each t.co link (signed-in anchors carry no title with the full URL),
//   - URLs X hides from the text and shows only as a link card,
//   - the view count (X dropped it from the signed-in metrics label in late 2026),
//   - the full text of long posts the timeline clips behind "Show more" (own and quoted),
//   - the reply parent of self-thread continuations (the profile shows no "Replying to" for those).
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const tweetOf = o => (o && o.__typename === 'TweetWithVisibilityResults' ? o.tweet : o);
const isTweet = o => o && o.__typename === 'Tweet' && o.rest_id && o.legacy;
const screenName = t => {
  const u = t.core && t.core.user_results && t.core.user_results.result;
  return (u && ((u.core && u.core.screen_name) || (u.legacy && u.legacy.screen_name))) || null;
};
function info(t) {
  const L = t.legacy;
  const note = t.note_tweet && t.note_tweet.note_tweet_results && t.note_tweet.note_tweet_results.result;
  const urls = [...((L.entities && L.entities.urls) || []), ...((note && note.entity_set && note.entity_set.urls) || [])]
    .filter(u => u.url && u.expanded_url).map(u => ({ url: u.url, expanded: u.expanded_url }));
  const q = tweetOf(t.quoted_status_result && t.quoted_status_result.result);
  return {
    id: t.rest_id, handle: screenName(t), urls, full_text: (note && note.text) || null,
    views: t.views && /^\d+$/.test(String(t.views.count ?? '')) ? Number(t.views.count) : null,
    in_reply_to_id: L.in_reply_to_status_id_str || null, in_reply_to: L.in_reply_to_screen_name || null,
    conversation_id: L.conversation_id_str || null,
    quoted_id: L.quoted_status_id_str || (isTweet(q) ? q.rest_id : null),
    quoted: isTweet(q) ? info(q) : null,
  };
}

// id -> info, over every net/ response of the given run directories (later runs win).
export function loadNet(runDirs) {
  const byId = new Map();
  const walk = o => {
    if (Array.isArray(o)) { o.forEach(walk); return; }
    if (!o || typeof o !== 'object') return;
    const t = tweetOf(o);
    if (isTweet(t)) byId.set(t.rest_id, info(t));
    for (const v of Object.values(o)) walk(v);
  };
  for (const d of runDirs) {
    const net = path.join(d, 'net');
    if (!fs.existsSync(net)) continue;
    for (const f of fs.readdirSync(net).filter(f => f.endsWith('.json.gz')).sort()) {
      try { walk(JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(net, f))).toString('utf8'))); } catch { /* not JSON: skip */ }
    }
  }
  return byId;
}

// The account's profile as the page's own UserByScreenName response records it (exact counts, expanded website),
// in the same shape parseProfile produces from the DOM. null when the run holds no such response.
export function loadProfile(runDir, handle) {
  const net = path.join(runDir, 'net');
  if (!fs.existsSync(net)) return null;
  let found = null;
  for (const f of fs.readdirSync(net).filter(f => /UserByScreenName\.json\.gz$/.test(f)).sort()) {
    try {
      const u = JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(net, f))).toString('utf8')).data.user.result;
      if (u && u.core && u.core.screen_name && u.core.screen_name.toLowerCase() === handle.toLowerCase()) found = u;
    } catch { /* not a user record: skip */ }
  }
  if (!found) return null;
  const u = found, bio = u.profile_bio || {}, n = x => (x == null ? null : Number(x).toLocaleString('en-US'));
  const site = ((bio.entities && bio.entities.url && bio.entities.url.urls) || [])[0];
  const joined = u.core.created_at ? new Date(u.core.created_at) : null;
  return {
    handle: u.core.screen_name, name: u.core.name, user_id: u.rest_id || null,
    verified: !!u.is_blue_verified, bio: expand(bio.description || '', ((bio.entities && bio.entities.description && bio.entities.description.urls) || []).map(x => ({ url: x.url, expanded: x.expanded_url }))),
    location: (u.location && u.location.location) || '',
    website: site ? { text: site.display_url, via: site.url, url: site.expanded_url } : null,
    joined: joined ? `Joined ${joined.toLocaleString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' })}` : null,
    following: n(u.relationship_counts && u.relationship_counts.following),
    followers: n(u.relationship_counts && u.relationship_counts.followers),
    posts_count: u.tweet_counts && u.tweet_counts.tweets != null ? `${n(u.tweet_counts.tweets)} posts` : null,
    avatar: u.avatar && u.avatar.image_url ? u.avatar.image_url.replace(/_normal(\.\w+)$/, '_400x400$1') : null,
    banner: u.banner && u.banner.image_url ? `${u.banner.image_url}/1500x500` : null,
    pinned: (u.pinned_items && u.pinned_items.tweet_ids_str) || [],
    source: 'api',
  };
}

const expand = (s, urls) => urls.reduce((acc, u) => acc.split(u.url).join(u.expanded), s || '');
const expandLinks = (links, urls, text) => {
  const out = (links || []).map(l => {
    const hit = urls.find(u => u.url === l.url || u.url === l.via);
    return hit ? { ...l, url: hit.expanded } : l;
  });
  // URLs X hides from the displayed text (a link card's URL) still belong to the post.
  for (const u of urls) if (!out.some(l => l.url === u.expanded) && !(text || '').includes(u.expanded)) out.push({ url: u.expanded, via: u.url, text: '', in_text: false, from: 'net' });
  return out;
};
const sameHandle = (a, b) => !a || !b || a.toLowerCase() === b.toLowerCase();

// The full text X served for a long post, when it is the same text the page showed the beginning of; null otherwise.
// A trailing link to the quoted post is dropped, as the page drops it.
const squash = s => (s || '').replace(/https?:\/\/\S+|\b(?:x|twitter)\.com\/\S+/g, '').replace(/\s+/g, '');
export function fullText(shown, n, quotedId) {
  if (!n || !n.full_text) return null;
  let full = expand(n.full_text, n.urls || []).trim();
  if (quotedId) full = full.replace(new RegExp(`\\s*https?://(?:x|twitter)\\.com/\\w+/status/${quotedId}\\S*$`), '');
  const a = squash(shown), b = squash(full);
  return b.length >= a.length && b.startsWith(a.slice(0, 60)) ? full : null;
}

// Returns the raw row with gaps filled from its API record; the row is returned unchanged when there is none.
export function enrich(raw, net) {
  const n = net.get(raw.id);
  if (!n || !sameHandle(n.handle, raw.handle)) return raw;
  const out = { ...raw, text: expand(raw.text, n.urls) };
  const full = raw.truncated && fullText(out.text, n, n.quoted_id);
  if (full) { out.text = full; out.truncated = false; }
  out.links = expandLinks(raw.links, n.urls, out.text);
  if (!(raw.replying_to || []).length && n.in_reply_to) out.replying_to = [n.in_reply_to];
  out.in_reply_to_id = n.in_reply_to_id;
  out.api_views = n.views;
  const q = raw.quoted;
  if (q && !q.ref && n.quoted_id && (q.unavailable || sameHandle(q.handle, n.quoted && n.quoted.handle))) {
    const qn = n.quoted || { urls: [] };
    out.quoted = { ...q, id: q.id || n.quoted_id, handle: q.handle || qn.handle || null };
    if (!q.unavailable) { const qt = expand(q.text, qn.urls); out.quoted.text = qt; const qf = fullText(qt, qn, qn.quoted_id); if (qf && squash(qf).length > squash(qt).length) out.quoted.text = qf; out.quoted.links = expandLinks(q.links, qn.urls, out.quoted.text); }
  } else if (!q && n.quoted && n.quoted_id) {
    // The page rendered no quote card for a post the API records as a quote.
    out.quoted = { id: n.quoted_id, handle: n.quoted.handle, name: '', text: '', links: [], media: [], from: 'net' };
  }
  return out;
}

// Ids of the account's own posts that X served as timeline entries (tweet_results, never quoted or reposted
// posts) in one run's stored profile-timeline responses. Shows how far back the timeline was actually served,
// independently of how far the page rendered before the run stopped.
// `surface` narrows it to one profile tab; by default the posts tab, the replies tab and searches count.
const TAB_FILES = { posts: /-User(Originals\w*|Tweets(?!AndReplies)\w*)\.json\.gz$/, replies: /-User(Replies\w*|TweetsAndReplies\w*)\.json\.gz$/, search: /-SearchTimeline\.json\.gz$/ };
export function timelineOwnIds(runDir, handle, surface) {
  const tabs = surface ? [TAB_FILES[surface]] : Object.values(TAB_FILES);
  const ids = []; const h = handle.toLowerCase();
  const walk = o => {
    if (Array.isArray(o)) { o.forEach(walk); return; }
    if (!o || typeof o !== 'object') return;
    for (const [k, v] of Object.entries(o)) {
      if (k === 'tweet_results' && v && v.result) {
        const t = tweetOf(v.result);
        // The search page serves the account's reposts as "RT @author" rows under the account's name; the page shows
        // them as the original author's post, so they are not own posts the capture could have missed.
        const repost = t && t.legacy && (t.legacy.retweeted_status_result || t.legacy.retweeted_status_id_str || /^RT @\w+: /.test(t.legacy.full_text || ''));
        if (isTweet(t) && !repost && (screenName(t) || '').toLowerCase() === h) ids.push(t.rest_id);
      }
      if (k !== 'quoted_status_result' && k !== 'retweeted_status_result') walk(v);
    }
  };
  const net = path.join(runDir, 'net');
  if (!fs.existsSync(net)) return ids;
  for (const f of fs.readdirSync(net).filter(f => tabs.some(re => re.test(f))).sort()) {
    try { walk(JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(net, f))).toString('utf8'))); } catch { /* not JSON: skip */ }
  }
  return ids;
}

// How a run's surface really stopped. capture up to 1.2.0 cleared the timeline error when it tried to recover, so a
// run whose last timeline response was an error could be stored as end_of_timeline. run.json is immutable evidence;
// the stored responses decide: a tab did not end when the last page X answered carried errors.
export function stopReason(runDir, surf) {
  const stop = surf.stop_reason || '';
  const net = path.join(runDir, 'net');
  if (stop !== 'end_of_timeline' || !TAB_FILES[surf.surface] || !fs.existsSync(net)) return stop;
  // 1.3.1 changed tab to recover, which reopened the timeline at the top, and then stored a standstill there as the end.
  if (surf.retries && !('restarts' in surf)) return 'server_error';
  const last = fs.readdirSync(net).filter(f => TAB_FILES[surf.surface].test(f)).sort().pop();
  if (!last) return stop;
  try {
    const j = JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(net, last))).toString('utf8'));
    return j.errors && j.errors.length ? 'server_error' : stop;
  } catch { return stop; }
}

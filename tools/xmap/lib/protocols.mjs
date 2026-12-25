// accounts/<handle>/protocols.json: the account's regimens as data, one line per statement, each tied to its posts.
// The map tells them in prose; this file is what the dashboard tracks. Contract:
//   read_through  id of the newest post read into the ledger; later kept posts that name a tracked item are shown as
//                 "not yet filed" until the weekly map refresh files them.
//   groups, items item = { id, name, group, match }, match being a case-insensitive regular expression.
//   entries       { posts, who: own|advises|endorses, kind, items: [{ item, kind, dose, route, timing, duration }], purpose,
//                 result, quote, inferred, by, goal, situation, then, context, form, list }. A field the posts do not give is left out;
//                 an item's own kind overrides the entry's.
//                 then    = the use happened long before the post ("in residency"); it never counts as current.
//                 context = the numbers stand in the post he answers or quotes (always so for `endorses`).
//                 form    = the entry is about one form of the item, not the item as a whole.
//                 list    = compounds named without a regimen.
//   routines      a time-of-day or situation view; every step rests on ledger entries of the same item.
const WHO = ['own', 'advises', 'endorses'];
export const KINDS = ['use', 'test', 'start', 'resume', 'break', 'stop', 'plan', 'avoid', 'rule'];
const FIELDS = ['dose', 'route', 'timing', 'duration'];
const norm = s => String(s || '').normalize('NFKC').replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"').replace(/\s+/g, ' ').trim().toLowerCase();
const numbers = s => norm(s).match(/\d*\.?\d+/g) || [];
export const matcher = item => new RegExp(item.match, 'i');

// The map's regimen subsections: every post they cite has to be in the ledger.
export function mapRegimenIds(md) {
  const ids = new Set();
  for (const part of md.split(/^### /m).slice(1)) {
    if (!/^(Regimens he|Regimens she|Regimens they|Regimens reported|Regimens recommended|Other people's regimens)/.test(part)) continue;
    for (const m of part.split(/^## /m)[0].matchAll(/\[p:(\d+)\]/g)) ids.add(m[1]);
  }
  return [...ids];
}

// -> [{ name, ok, detail }]
export function checkProtocols(L, byId, kept, md = '') {
  const res = [];
  const report = (name, bad, good = '') => res.push({ name, ok: !bad.length, detail: bad.length ? `${bad.length}: ${bad.slice(0, 6).join(' | ')}` : good });
  const items = new Map(L.items.map(i => [i.id, i])), groups = new Set(L.groups.map(g => g.id));
  const schema = [], posts = [], quotes = [], nums = [], named = [], steps = [];
  if (items.size !== L.items.length) schema.push('item ids repeat');
  if (!/^\d+$/.test(L.read_through || '')) schema.push('read_through');
  for (const i of L.items) { if (!groups.has(i.group)) schema.push(`${i.id}: group`); try { matcher(i); } catch { schema.push(`${i.id}: match`); } }

  const own = ids => norm(ids.map(id => byId.get(id)?.text).join(' \n '));
  const all = ids => norm(ids.map(id => byId.get(id)).map(p => p && `${p.text} ${p.quoted?.text || ''} ${p.parent?.text || ''}`).join(' \n '));
  const resolve = (ids, at) => { for (const id of ids || []) if (!byId.has(id)) posts.push(`${at}: ${id} not in posts.jsonl`); else if (kept && !kept.has(id)) posts.push(`${at}: ${id} skipped by triage`); };
  const verbatim = (s, hay) => norm(s).split(/\s*(?:\[\.\.\.\]|\[\u2026\])\s*/).every(x => hay.includes(x));
  const inline = (s, hay, at) => { for (const m of String(s || '').matchAll(/"([^"]+)"/g)) if (!verbatim(m[1].replace(/[.,]$/, ''), hay)) quotes.push(`${at}: "${m[1]}"`); };
  const digits = (s, hay, at) => { const have = new Set(numbers(hay)); for (const n of numbers(s)) if (!have.has(n)) nums.push(`${at}: ${n} in "${s}"`); };

  for (const e of L.entries) {
    const at = e.posts?.[0] || '?';
    if (!e.posts?.length || !WHO.includes(e.who) || !KINDS.includes(e.kind) || !e.items?.length || !e.quote) { schema.push(at); continue; }
    if (e.who !== 'own' && !(L.goals || []).includes(e.goal)) schema.push(`${at}: goal`);
    resolve(e.posts, at);
    const mine = own(e.posts), wide = all(e.posts), fieldText = e.context || e.who === 'endorses' ? wide : mine;
    if (!verbatim(e.quote, mine)) quotes.push(`${at}: "${e.quote}"`);
    for (const k of ['purpose', 'result']) { inline(e[k], mine, at); digits(e[k], wide, at); }
    for (const i of e.items) {
      const def = items.get(i.item);
      if (i.kind && !KINDS.includes(i.kind)) schema.push(`${at}: kind ${i.kind}`);
      if (!def) { schema.push(`${at}: item ${i.item}`); continue; }
      if (!matcher(def).test(fieldText) && !e.inferred) named.push(`${at}: ${i.item}`);
      for (const f of FIELDS) digits(i[f], fieldText, at);
    }
  }
  const backing = new Map();
  for (const e of L.entries) for (const i of e.items || []) for (const id of e.posts || []) backing.set(`${i.item}:${id}`, 1);
  for (const r of L.routines || []) {
    const routinePosts = [...new Set([...(r.posts || []), ...r.slots.flatMap(s => s.steps.flatMap(x => x.posts))])];
    inline(r.lead, own(routinePosts), r.id);
    for (const s of r.slots) for (const x of s.steps) {
      const at = `${r.id}/${s.name}/${x.item}`;
      if (!items.has(x.item) || !x.text || !x.posts?.length) { schema.push(at); continue; }
      resolve(x.posts, at);
      digits(x.text, own(x.posts), at);
      for (const id of x.posts) if (!backing.has(`${x.item}:${id}`)) steps.push(`${at}: ${id} has no ledger entry for it`);
    }
    for (const s of r.slots) digits(s.name, own(s.steps.flatMap(x => x.posts)), `${r.id}/${s.name}`);
  }
  const have = new Set(L.entries.flatMap(e => e.posts || []));
  report('protocols.schema', schema, `items=${items.size} entries=${L.entries.length} routines=${(L.routines || []).length}`);
  report('protocols.posts_kept', posts, `posts=${have.size}`);
  report('protocols.quotes_verbatim', quotes);
  report('protocols.numbers_in_post', nums);
  report('protocols.items_named', named);
  report('protocols.routines_backed', steps);
  const missing = mapRegimenIds(md).filter(id => !have.has(id));
  report('protocols.covers_map', missing.length ? [`regimen posts cited in map.md without an entry: ${missing.slice(0, 5).join(',')}${missing.length > 5 ? ` and ${missing.length - 5} more` : ''}`] : [], md ? `map_regimen_posts=${mapRegimenIds(md).length}` : 'no map');
  return res;
}

const DAY = 864e5;
// Everything the page shows, computed from the ledger and the posts. `asOf` is the newest stored post, so the same
// files always give the same view.
export function protocolView(L, posts, keptFn, asOf, gaps = []) {
  const byId = new Map(posts.map(p => [p.id, p]));
  const day = id => byId.get(id)?.created_at.slice(0, 10) || null;
  const author = id => byId.get(id)?.author;
  const entries = L.entries.map((e, n) => ({ ...e, n, d: day(e.posts[0]), d2: e.posts.map(day).filter(Boolean).sort().pop() || null, a: author(e.posts[0]) }))
    .sort((a, b) => (a.d < b.d ? 1 : a.d > b.d ? -1 : b.n - a.n));
  // What moved: walk his own statements oldest first and mark a first report or a new dose per item.
  const seen = {};
  for (const e of [...entries].reverse()) {
    if (e.who !== 'own' || e.form || e.kind === 'avoid' || e.kind === 'plan' || e.list || e.then) continue;
    e.items = e.items.map(i => {
      if (['avoid', 'plan'].includes(i.kind)) return i;
      const s = (seen[i.item] ||= { n: 0 }), out = { ...i };
      if (!s.n++) out.first = true;
      if (i.dose && /\d/.test(i.dose)) { if (s.dose && s.dose !== i.dose) out.was = s.dose; s.dose = i.dose; }
      return out;
    });
  }
  const items = L.items.map(it => {
    const re = matcher(it);
    const mine = entries.filter(e => e.items.some(i => i.item === it.id)).map(e => ({ e, i: e.items.find(i => i.item === it.id) })).map(({ e, i }) => ({ e: i.kind ? { ...e, kind: i.kind } : e, i }));
    // `first` = first own statement in the ledger; `ownNow` leaves out plans, recollections and single forms.
    const ownAll = mine.filter(x => x.e.who === 'own'), ownNow = ownAll.filter(x => !x.e.then && !x.e.form && !x.e.list && x.e.kind !== 'plan');
    const last = ownNow[0] || null;
    // The latest value he stated; for the dose, the latest one that is a number ("high dose" says less than an older 240mg).
    const stated = f => { const c = ownNow.filter(y => y.i[f] && !['stop', 'avoid'].includes(y.e.kind)); const x = (f === 'dose' && c.find(y => /\d/.test(y.i[f]))) || c[0]; return x ? { v: x.i[f], d: x.e.d, id: x.e.posts[0] } : null; };
    const age = last ? Math.round((Date.parse(asOf) - Date.parse(last.e.d2)) / DAY) : null;
    const status = !last ? (ownAll.some(x => x.e.then) ? 'past' : ownAll.length ? 'considered' : 'advice') : last.e.kind === 'avoid' ? 'avoids' : last.e.kind === 'stop' ? 'stopped' : last.e.kind === 'break' ? 'break' : age <= 90 ? 'recent' : age <= 365 ? 'year' : 'older';
    const months = {}; let n = 0;
    for (const p of posts) if (keptFn(p) && re.test(p.text)) { n++; const m = p.created_at.slice(0, 7); months[m] = (months[m] || 0) + 1; }
    return { id: it.id, name: it.name, group: it.group, match: it.match, status, last: last && last.e.d2, dose: stated('dose'), route: stated('route'), timing: stated('timing'), duration: stated('duration'),
      own: ownAll.length, advice: mine.length - ownAll.length, mentions: n, months };
  });
  const cut = BigInt(L.read_through);
  const names = L.items.map(i => [i.id, matcher(i)]);
  const unfiled = posts.filter(p => keptFn(p) && BigInt(p.id) > cut)
    .map(p => ({ id: p.id, a: p.author, d: p.created_at.slice(0, 10), x: p.text.length > 280 ? p.text.slice(0, 279) + '…' : p.text, items: names.filter(([, re]) => re.test(p.text)).map(([id]) => id) }))
    .filter(p => p.items.length);
  const dates = {};
  for (const r of L.routines || []) for (const s of r.slots) for (const x of s.steps) for (const id of x.posts) dates[id] = day(id);
  return { as_of: asOf.slice(0, 10), read_through: day(L.read_through), groups: L.groups, goals: L.goals || [], items, routines: L.routines || [], dates, gaps, unfiled,
    entries: entries.map(({ n, ...e }) => e) };
}

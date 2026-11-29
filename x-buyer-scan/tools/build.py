"""Build x-buyer-scan/leads.csv from tools/leads.json (curated judgments) and work/posts.jsonl (captured posts).

Scores are computed here from the spec's components, never typed by hand:
  role       dm 35 | senior 20 | ic 8
  company    known 30 (target or channel named in case_context) | ai_pharma 20 | investor 15 | other 5
  signal     demand 25 | deal 25 | pain 18 | benchmark 18 | hiring 15 | named_target 10 | network 10 (not in the
             spec's table; scored as named_target)
  recency    post <= 90 days before TODAY 10 | <= 180 days 6 | older 2
Every evidence post must be a post captured in this session (work/posts.jsonl); its date comes from the post id.
A lead without role_evidence_url is refused (it belongs in report.md's unverified section).
Usage: python3 -I x-buyer-scan/tools/build.py
"""
import csv, json, os, sys
from datetime import datetime, timezone

W = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
TODAY = datetime(2026, 11, 29, tzinfo=timezone.utc)
ROLE = {'dm': 35, 'senior': 20, 'ic': 8}
COMPANY = {'known': 30, 'ai_pharma': 20, 'investor': 15, 'other': 5}
SIGNAL = {'demand': 25, 'deal': 25, 'pain': 18, 'benchmark': 18, 'hiring': 15, 'named_target': 10, 'network': 10}
TIERS = {'pharma', 'ai_discovery', 'channel', 'investor', 'other'}
COLS = ['rank', 'name', 'x_handle', 'title', 'company', 'company_tier', 'signal_type', 'best_fit_model', 'score',
        'evidence_post_url', 'post_date', 'role_evidence_url', 'why', 'outreach_angle']

posts = {}
for line in open(os.path.join(W, 'work', 'posts.jsonl')):
    r = json.loads(line)
    posts[r['id']] = r
leads = json.load(open(os.path.join(W, 'tools', 'leads.json')))
errors, rows = [], []
for L in leads:
    p = posts.get(L['post_id'])
    if not p:
        errors.append(f"{L['x_handle']}: post {L['post_id']} not captured this session"); continue
    if p['author']['handle'].lower() != L['x_handle'].lower():
        errors.append(f"{L['x_handle']}: post {L['post_id']} is by @{p['author']['handle']}"); continue
    if not L.get('role_evidence_url'):
        errors.append(f"{L['x_handle']}: no role evidence"); continue
    if L['company_tier'] not in TIERS or L['signal_type'] not in SIGNAL or L['best_fit_model'] not in (1, 2, 3, 4, 5):
        errors.append(f"{L['x_handle']}: bad tier/signal/model"); continue
    d = datetime.fromisoformat(p['created_at'].replace('Z', '+00:00'))
    age = (TODAY - d).days
    rec = 10 if age <= 90 else 6 if age <= 180 else 2
    parts = {'role': ROLE[L['role']], 'company': COMPANY[L['company_fit']], 'signal': SIGNAL[L['signal_type']], 'recency': rec}
    rows.append({**L, 'score': sum(parts.values()), 'parts': parts, 'post_date': d.date().isoformat(), 'age_days': age,
                 'evidence_post_url': p['url'], 'likes': p['metrics']['likes'], 'post_text': p['text']})
if errors:
    print('\n'.join('ERROR ' + e for e in errors)); sys.exit(1)
# Merge duplicate authors: keep the strongest post.
best = {}
for r in rows:
    k = r['x_handle'].lower()
    if k not in best or r['score'] > best[k]['score']:
        best[k] = r
rows = sorted(best.values(), key=lambda r: (-r['score'], r['post_date']), reverse=False)
for i, r in enumerate(rows, 1):
    r['rank'] = i
with open(os.path.join(W, 'leads.csv'), 'w', newline='') as f:
    w = csv.DictWriter(f, fieldnames=COLS, extrasaction='ignore')
    w.writeheader()
    for r in rows:
        w.writerow({**r, 'x_handle': '@' + r['x_handle']})
json.dump(rows, open(os.path.join(W, 'work', 'leads_scored.json'), 'w'), indent=1, ensure_ascii=False)
for r in rows:
    print(f"{r['rank']:>2} {r['score']:>3} {r['parts']} @{r['x_handle']} m{r['best_fit_model']} {r['signal_type']} {r['post_date']}")

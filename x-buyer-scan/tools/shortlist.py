# Relevance pre-filter for manual review: post text must carry domain vocabulary; prints one block per author.
import json, re, sys
DOM = re.compile(r"admet|dmpk|\bassays?\b|drug[- ]discover|small[- ]molecule|medicinal chem|cheminform|preclinical|techbio|drug design|\bpharma\b|pharmaceutical|toxicolog|bioactivity|protein[- ]ligand|binding affinity", re.I)
qset = set(sys.argv[1].split(',')) if len(sys.argv) > 1 else None
seen = {}
for l in open('x-buyer-scan/work/posts.jsonl'):
    r = json.loads(l)
    if qset and not set(r['qids']) & qset: continue
    if not DOM.search(r['text']): continue
    seen.setdefault(r['author']['handle'], []).append(r)
for h, rs in seen.items():
    a = rs[0]['author']
    print(f"@{h} | {a['name']} | f={a['followers']} | {a['bio'][:150]!r} | aff={a['affiliation']} | loc={a['location']}")
    for r in rs[:3]:
        print(f"   {r['created_at'][:10]} L{r['metrics']['likes']} {','.join(r['qids'])} {r['url']}")
        print(f"     {r['text'][:200]!r}")
print(len(seen), 'authors', file=sys.stderr)

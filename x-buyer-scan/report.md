# Buyer scan: single-protocol pharmacology archive — X leads

Scan date 2026-11-29. 27 qualified named leads in [`leads.csv`](leads.csv); 21 score ≥ 70. Every row's evidence post
was served to this session's signed-in browser and is in the captured set; every role was confirmed from an opened
source (X bio as served in the same session, company page, or a web-search result), linked per row.

**Headline finding.** No individual at a large pharma company qualified. Pharma decision-makers on data budgets do not
post buyer signals on X; pharma demand shows up only through company accounts (Merck/MSD × Isomorphic Labs,
2026-11-19) and through the partners of **Lilly TuneLab**, which is the single densest hub in the data: Tamarind (inference
layer), Benchling, CDD Vault, insitro, Twist and Ginkgo Datapoints all announced TuneLab agreements this year. Reaching
GSK, AstraZeneca, Lilly, Pfizer and the rest by name needs a different source (see *Next levers*).

## Top 15 leads and outreach notes

Score = role + company fit + signal + recency (components in `leads.csv` via `tools/build.py`).

1. **Robin Röhm — CEO & Co-founder, Apheris (channel) · 100 · model 4.** His consortium post with Ginkgo Datapoints
   (AbbVie, argenx, Lundbeck, Takeda) says pharma's own datasets "were built from assays that were never meant to be
   combined" ([post](https://x.com/RoehmRobin/status/2104910027479748660), 2026-09-29). That sentence is the archive's
   pitch. Apheris already runs federated ADMET networks with pharma members, so the ask is a seat for the archive as a
   one-protocol reference set inside the ADMET network, licensed non-exclusively per member with field-of-use limits,
   plus an option to generate new compounds under the same protocol. Note: Ginkgo Datapoints, his consortium
   co-lead, is a competitor; position the archive as the consistency anchor Ginkgo's new data lacks (20 years, one
   protocol, clinical outcomes on 300 drugs).
2. **Alex Zhavoronkov — Founder & CEO, Insilico Medicine (known target) · 92 · model 4.** He announced the Liquid AI
   partnership on data security for pharma ([post](https://x.com/biogerontology/status/2029008140600303915),
   2026-03-04). In his #ScienceAIBench series he reported frontier models hitting a "performance wall" on microsomal
   clearance using a proprietary dataset ([post](https://x.com/biogerontology/status/2023004367582880011)). Offer the
   pipeline tier, about 700 compounds absent from public sources, as fresh training and benchmark data for Insilico's
   ADMET specialist models. Readout dependency: this fits directly if the assay is a metabolism or clearance readout,
   and less well otherwise.
3. **Joshua Meier — Co-founder & CEO, Chai Discovery (known target) · 92 · model 1.** Chai is "building a custom
   foundation model trained on Lilly's proprietary data" ([post](https://x.com/joshim5/status/2009635097562001825),
   2026-01-09) and announced a Pfizer deployment on 2026-06-04
   ([company post](https://x.com/chaidiscovery/status/2062612140876288203)). Chai trains on partner wet-lab data, so
   the pitch is per-programme data generation under the restarted protocol, tied to the archive through the marketed
   drugs, so that partner models get consistent fine-tuning and validation data.
4. **Deniz Kavi — Co-founder & CEO, Tamarind Bio · 86 · model 2.** Tamarind was selected to "build, host, and operate
   the inference infrastructure layer for TuneLab2.0" ([post](https://x.com/kavi_deniz/status/2064739631422144717),
   2026-06-10) and serves "8 of the top 20 pharma" (Series A post, 2026-02-26). It is the shortest route to put a
   hosted archive-trained predictor in front of pharma medicinal-chemistry and safety teams, priced per query, with
   Tamarind as distributor.
5. **Jacob Trefethen — Head of Life Sciences and Curing Diseases, OpenAI Foundation (funder) · 85 · model 1.** He
   lists OpenADMET among the projects the Foundation supports: open ADMET datasets, benchmarks and blinded
   competitions ([post](https://x.com/JacobTref/status/2099900854916821175), 2026-09-15). He controls grant money for
   exactly this data category. Pitch a funded generation project: restart the protocol on an open compound set, using
   the archive as proof of 20-year reproducibility, with outputs released openly. The proprietary archive stays out of
   the grant.
6. **Sergey Edunov — CTO, Genesis Molecular AI (known target) · 85 · model 1.** He heads model training at Genesis,
   which open-sources the audited training data behind its potency model (portfolio post by NVentures, 2026-11-20). His
   own post is about using data to find model failure modes
   ([post](https://x.com/edunov/status/2098490743421809100), 2026-09-11). Lead with archive compounds as failure-mode
   probes for Genesis's models, then convert to per-programme data generation. Genesis's Incyte partnership
   ([company post](https://x.com/genesismolai/status/2057134349611672047)) is a natural first programme.
7. **Ben Birnbaum — Co-founder, President & CTO, Inductive Bio · 83 · model 3.** "One of the central challenges of
   advancing AI for medicinal chemistry is the lack of high quality evaluation sets", because public benchmarks leak
   into model development ([post](https://x.com/benbirnbaum/status/2125278378001326402), 2026-11-24, on Inductive ×
   NVIDIA BioNeMo). The archive answers that problem: never published, replicate depth that sets the noise ceiling, and
   clinical anchoring. Propose an independent blind score of Inductive's Beacon models that they can show pharma.
8. **Josh Haimson — Co-founder & CEO, Inductive Bio · 83 · model 4.** He celebrates Inductive's fourth straight
   OpenADMET win ([post](https://x.com/Just_Joshing/status/2118764555656651018), 2026-11-06). Birnbaum's own account
   of why they win is "our data", built through Inductive's pre-competitive ADMET consortium. Haimson holds the budget,
   so the pitch is a non-exclusive marketed-drug plus pipeline licence that feeds the consortium. Send it together
   with lead 7: one company, two angles (licence and certification).
9. **Mathurin Dorel — CSO, Tychobio · 83 · model 3.** He noted that the best model scores only 52 % on Apheris's
   private pharma co-folding benchmark, "far from saturation"
   ([post](https://x.com/MathSRIsh/status/2099647065743585377), 2026-09-14). The formula scores him high, but the fit is
   weak: Tychobio designs RNA therapies. Contact only to test interest in certification scoring; do not prioritise.
10. **Ron Alfa — Co-founder & CEO, Noetik · 82 · model 4.** He wrote that "it would be cool to look at using the human
    model on a large dataset of preclinical multi-species data"
    ([post](https://x.com/Ronalfa/status/2053672275787014461), 2026-05-11). That is the only explicit demand post in the
    scan. Noetik signed a five-year model-licensing deal with GSK in January (DCVC post, lead 15). Fit depends on the
    readout: strong if the assay is a preclinical or translational measure; the 300 marketed drugs with known clinical
    outcomes are the bridge set he described.
11. **Nan Li — Founder, Dimension Capital · 81 · model 3.** He led Tamarind's Series A and announced the TuneLab deal
    ([post](https://x.com/nanli/status/2064768140102529188), 2026-06-10). Investors in model infrastructure need a way
    to tell good models from bad ones. Offer held-out scoring as a due-diligence service on Dimension's AI-bio deals.
12. **Sri Kosuri — Co-founder & CEO, Octant Bio · 79 · model 4.** "The art of assay design is vastly underappreciated &
    a huge source of alpha in biotech" ([post](https://x.com/srikosuri/status/2092341882433196166), 2026-08-25, on
    Octant generating the CYP data for OpenADMET). Octant is a potential competitor on model 1, so the angle is the
    marketed-drug tier as a cross-lab calibration anchor for Octant's assays, not new data generation.
13. **Andrew White — Co-founder, Edison Scientific / FutureHouse · 79 · model 3.** He publishes analysis of
    OpenADMET's PXR challenge ([post](https://x.com/andrewwhite01/status/2073143472622813456), 2026-07-03), and Edison
    builds AI scientists that need evaluation on chemistry they have not seen. Offer a private holdout as a standing
    evaluation for Edison's agents.
14. **Rim Shayakhmetov — Principal AI Model Lead, Insilico Medicine · 78 · model 3.** His ADMET specialist model v2 is
    "strict SOTA on 17 (!) of 28 tasks" ([post](https://x.com/RimShayakhmetov/status/2120210746198151646),
    2026-11-10), all on public tasks. A never-trained-on set tests that claim. He is the technical champion to pair
    with lead 2's licence pitch.
15. **James Hardiman — General Partner, DCVC · 77 · model 1.** He framed Noetik's "$50m upfront + data generation +
    license deal with GSK" as putting a price on techbio data
    ([post](https://x.com/hardimanjames/status/2009381488345973034), 2026-01-08). Use that deal as the reference
    structure for model 1, and ask for introductions to DCVC portfolio companies that need small-molecule assay data.

Ranks 16–27 are in `leads.csv`: Naomi Handly (Octant/OpenADMET, hiring a team lead for the OpenADMET team; marketed-drug
tier only, because OpenADMET publishes openly), Barry Bunin (CDD Vault, bringing TuneLab into the Vault), Jonathan
Hall (Qubigen, federated design "on data that never leaves"), Vineeta Agarwala (a16z GP), Bogdan Zagribelnyy and
Vladimir Aladinskiy (Insilico benchmark owners), Becky Pferdehirt (Radial, scaling OpenADMET blind challenges, a
model 3 operator), Sajith Wickramasekara (Benchling × TuneLab), Zak Doric (a16z, Lilly co-hosted events), Hannah Xu
(Etna Labs, data broker to frontier labs), Vega Shah (NVentures, Genesis portfolio) and Georgia Channing (Hugging Face,
OpenADMET challenge host).

## Qualified leads per business model

| Model | Leads | Highest-scoring |
|---|---|---|
| 1 Data-generation platform | 4 | Meier (Chai), Trefethen (OpenAI Foundation), Edunov (Genesis), Hardiman (DCVC) |
| 2 Predictive-model service | 3 | Kavi (Tamarind), Bunin (CDD Vault), Wickramasekara (Benchling): all distribution channels into TuneLab-style model marketplaces |
| 3 Scoring and certification | 12 | Birnbaum (Inductive), Dorel, Li, White, Shayakhmetov |
| 4 Non-exclusive licences | 8 | Röhm (Apheris), Zhavoronkov (Insilico), Haimson (Inductive), Alfa (Noetik) |
| 5 Repurposing / translational | 0 | None qualified. The one candidate is unverified (below) |

By tier: ai_discovery 14, investor 7, channel 6, pharma 0. Signals: benchmark 10, deal 9, network 4, demand 1, pain 1,
hiring 1, named-target 1.

Reading: model 3 has the most visible demand on X, because the OpenADMET blind-challenge community argues in public
about leakage and evaluation. Model 1's natural buyers (Chai, Genesis, Inductive) exist and are funded, but they
signal through deals, not requests. Model 4 has the strongest single lead (Apheris).

## Coverage

- **Access.** No X API, by your decision: every read went through your signed-in X session in stock headed
  Chromium (`tools/search.mjs`) at reading pace, on X's **Latest** search tab, newest first. Only the search page's own
  `SearchTimeline` responses were stored; they supply likes, author bios and affiliation labels. The spec's
  full-archive/recent-search probe does not apply; website search reached back to the window start on every query.
- **Window.** 2026-01-01 → 2026-11-29 (`since:2026-01-01`). Every completed query stopped at `end_of_results`: X served
  the whole filtered result set, so the window is complete for each query string as X's search indexes it.
- **Operator mapping.** `-is:reply` → `-filter:replies`, `has:links` → `filter:links`, `-is:retweet` →
  `-filter:retweets`, `start_time` → `since:`. Q1–Q7 used `min_faves:10` natively (the spec's like filter), so no
  post-hoc filtering was needed.
- **Reads.** 891 posts read against the 6,000/day budget; 752 unique posts from 431 authors after merging queries.

| Query | Status / stop | Posts read (page) | Posts in page API responses | Oldest | Newest | Query string |
|---|---|---|---|---|---|---|
| smoke_q6 | ok:max_posts | 40 | 39 | 2026-11-23 | 2026-11-29 | `("Genesis Molecular" OR "Chai Discovery" OR Apheris OR Iambic OR Recursion OR Insilico OR OpenADMET OR BEACON) (data OR dataset OR assay) lang:en -filter:retweets min_faves:10 since:2026-01-01` |
| Q1 | ok:end_of_results | 13 | 13 | 2026-01-19 | 2026-11-16 | `("assay variability" OR "noisy labels" OR "inter-lab variability" OR "data quality") (ADMET OR toxicity OR "drug discovery") -filter:replies lang:en -filter:retweets min_faves:10 since:2026-01-01` |
| Q2 | ok:end_of_results | 5 | 5 | 2026-03-11 | 2026-11-05 | `("looking for" OR "anyone have" OR "need more") (dataset OR "experimental data" OR "assay data") ("drug discovery" OR ADMET OR "small molecule") lang:en -filter:retweets min_faves:10 since:2026-01-01` |
| Q3 | ok:end_of_results | 4 | 4 | 2026-04-09 | 2026-11-19 | `("data licensing" OR "data partnership" OR "proprietary data" OR "licenses data") ("drug discovery" OR pharma) filter:links lang:en -filter:retweets min_faves:10 since:2026-01-01` |
| Q4 | ok:end_of_results | 10 | 10 | 2026-01-19 | 2026-11-19 | `("data partnerships" OR "data acquisition" OR "external data" OR "data strategy") (hiring OR "join us" OR role) (biotech OR "drug discovery" OR pharma) lang:en -filter:retweets min_faves:10 since:2026-01-01` |
| Q5 | ok:end_of_results | 19 | 19 | 2026-03-26 | 2026-10-10 | `(benchmark OR leaderboard) (leakage OR contaminated OR overfit) (ADMET OR molecular OR "drug discovery") lang:en -filter:retweets min_faves:10 since:2026-01-01` |
| Q6 | ok:end_of_results | 81 | 80 | 2026-01-03 | 2026-11-29 | `("Genesis Molecular" OR "Chai Discovery" OR Apheris OR Iambic OR Recursion OR Insilico OR OpenADMET OR BEACON) (data OR dataset OR assay) lang:en -filter:retweets min_faves:10 since:2026-01-01` |
| Q7 | ok:end_of_results | 70 | 70 | 2026-01-04 | 2026-11-24 | `("federated learning" OR "ADMET Network" OR consortium) (pharma OR ADMET) lang:en -filter:retweets min_faves:10 since:2026-01-01` |
| F1 (1st) | blocked:rate_limited (false positive) | 16 | 20 | 2026-06-25 | 2026-11-24 | `(ADMET OR DMPK) (dataset OR "assay data" OR "experimental data" OR "proprietary data" OR "data quality") lang:en -filter:retweets since:2026-01-01` |
| F1 | ok:end_of_results | 34 | 34 | 2026-02-10 | 2026-11-24 | same as above |
| F2 | ok:end_of_results | 126 | 126 | 2026-01-05 | 2026-11-28 | `(OpenADMET OR "ADMET benchmark" OR "ADMET leaderboard" OR "ADMET challenge" OR "Polaris benchmark" OR "polaris hub") lang:en -filter:retweets since:2026-01-01` |
| F3 | ok:end_of_results | 141 | 141 | 2026-01-04 | 2026-11-28 | `(TuneLab OR Apheris OR "AISB" OR "AI Structural Biology" OR "ADMET Network" OR "federated ADMET") lang:en -filter:retweets since:2026-01-01` |
| F4 | ok:end_of_results | 152 | 152 | 2026-01-08 | 2026-11-27 | `("proprietary data" OR "proprietary dataset" OR "data moat" OR "data generation") ("drug discovery" OR techbio OR "small molecule") lang:en -filter:retweets since:2026-01-01` |
| F5 | ok:end_of_results | 49 | 49 | 2026-01-03 | 2026-11-11 | `(hERG OR "microsomal stability" OR "CYP inhibition" OR "metabolic stability" OR "hepatotoxicity" OR "DILI") ("machine learning" OR model OR AI) (data OR dataset) lang:en -filter:retweets since:2026-01-01` |
| F6 | ok:end_of_results | 112 | 112 | 2026-01-01 | 2026-11-28 | `("held-out" OR "blind challenge" OR "prospective validation" OR "out-of-distribution" OR "data leakage") (ADMET OR potency OR "binding affinity" OR "drug discovery") lang:en -filter:retweets since:2026-01-01` |
| F7 | ok:end_of_results | 19 | 19 | 2026-01-15 | 2026-11-28 | `(hiring OR "we're hiring" OR "join us") ("data partnerships" OR "business development" OR "head of data" OR "data acquisition") (biotech OR techbio OR "drug discovery") lang:en -filter:retweets since:2026-01-01` |

**Queries that returned nothing usable.** Q2 (demand), Q3 (deal), Q4 (hiring) and F7 (hiring) returned posts, but none
from a plausible buyer. Their hits were general AI-data, crypto and recruiter posts. Q2's demand vocabulary produced
zero demand signals; the one demand lead (Alfa) came from F1.

**Added queries F1–F7 and why.** Q1–Q7 served 202 posts and about 8 credible candidates. Two causes:
(a) `min_faves:10` removes practitioner posts in a niche this small, and (b) generic phrases ("data quality",
"proprietary data") match general AI-data and crypto posts, and X's website search also matches the text of linked
X Articles. The follow-ups dropped the like filter and used the field's own vocabulary:

- F1: ADMET/DMPK plus data terms.
- F2: OpenADMET and benchmark names, because Q6 showed OpenADMET blind challenges are where this community argues.
- F3: TuneLab, Apheris, AISB and federated ADMET, the consortium names Q6/Q7 surfaced.
- F4: proprietary data or data generation plus drug-discovery terms.
- F5: assay endpoints (hERG, microsomal stability, CYP, DILI), to find readout-specific buyers.
- F6: held-out, blind and leakage terms, for model 3.
- F7: hiring for data partnerships or BD.

F2–F4 produced most of the leads. Deviation from spec: F1–F7 have no like filter, so 6 leads have evidence posts under
10 likes: Edunov 3, Alfa 2, Hardiman 7, Hall 1, Bunin 2, Aladinskiy 7. The like count is not a column in `leads.csv`;
it is in `work/leads_scored.json`.

**Run incident.** The first F1 attempt stopped as `blocked:rate_limited` after 16 posts. It was a false positive: a
search result read "pk/pd/tox aren't really rate limiters", and the page signal matched post text. X had served the
page normally (no `errors`, 20 posts). The fix is in `tools/xmap/extract.js`: signals now read X's own page, not its
posts. A test fails on the old extractor and passes now (`docs/LESSONS.md` I1). You approved resuming.

## Company accounts (not scored)

| Account | Why it matters | Post |
|---|---|---|
| @Merck / @MSDInvents | Isomorphic Labs research collaboration using Merck's proprietary data (2026-11-19) | [post](https://x.com/Merck/status/2123383839196143943) |
| @chaidiscovery | Pfizer deploys Chai's frontier model (2026-06-04) | [post](https://x.com/chaidiscovery/status/2062612140876288203) |
| @genesismolai | Incyte partnership expanded (2026-05-20) | [post](https://x.com/genesismolai/status/2057134349611672047) |
| @InSilicoMeds | MMAI Gym trains LLMs on Insilico's proprietary data | [post](https://x.com/InSilicoMeds/status/2016922185630101880) |
| @inductive_bio | OpenADMET-ExpansionRx first place | [post](https://x.com/inductive_bio/status/2018819438678847840) |
| @NVIDIAHealth | BioNeMo team 3rd in OpenADMET CYP challenge; works with Inductive on held-out pharma data | [post](https://x.com/NVIDIAHealth/status/2121377773231235322) |
| @insitro | Models deployable inside the Lilly TuneLab network | [post](https://x.com/insitro/status/2107432321880396136) |
| @benchling | Lilly TuneLab models inside Benchling | [post](https://x.com/benchling/status/2009271421306888659) |
| @Terray_Tx | Universal potency model on its own chemical data (data-scale competitor) | [post](https://x.com/Terray_Tx/status/2024525636988260770) |
| @RecursionPharma | Known target; posts are clinical news, no data signal | [post](https://x.com/RecursionPharma/status/2123013675933974817) |
| @AppliedSciAI | Drug-rescue lab redesigning withdrawn compounds (model 5 adjacent) | [post](https://x.com/AppliedSciAI/status/2054605348187640253) |
| @Ginkgo / @SynBioBeta | Ginkgo Datapoints × Lilly TuneLab (competitor, not buyer) | [post](https://x.com/Ginkgo/status/2100195766279029085) |
| @RelationRx | Comparable, not buyer | [post](https://x.com/RelationRx/status/2115788285679202589) |
| @TwistBioscience | TuneLab provider agreement (antibody services, adjacent) | [post](https://x.com/TwistBioscience/status/2100195096012472612) |

Unverified targets from the brief: **Isomorphic Labs** is now confirmed as an active pharma-data partner (Merck,
2026-11-19), but no Isomorphic employee posted in the captured set (21 posts mention it, all from commentators,
investors or partners), so it is a company-level fact only. Mentions of the others in the 752 captured posts: Xaira 3,
Roche/Genentech 15, Sanofi 14, Novo Nordisk 10, Merck KGaA 0. All are from commentators, investors or partners,
never from the company's own staff, so none yields a person. Novo's most relevant mention is as buyer of a Ginkgo
autonomous lab ([John Cumbers post](https://x.com/johncumbers/status/2118872643533508760)).

## Unverified and excluded

| Person | Why not in the CSV |
|---|---|
| Nate Hindman (@NateHindman), "Building a drug rescue engine @AppliedSciAI" | Title not confirmed. A web search found no record of him, Applied Scientific Intelligence or CardioSafe. His post links a cardiac-toxicity prediction model to a literature agent ([post](https://x.com/NateHindman/status/2069424927049212264)). This is the only model 5 candidate: confirm on LinkedIn first. |
| Xinchen Wang (@xinchen_w), CEO Waypoint Bio | Role confirmed by X bio, but his own post argues automating "well-established in vitro assays" solves "the easiest least painful step" ([post](https://x.com/xinchen_w/status/2122153768695550133)), the opposite of this pitch. Excluded on fit, not role. |
| Leonardo Castorina, Arian Amaani (Apheris staff) | Roles confirmed by X bio; their posts are protein-design competitions and conference talks, with no buyer signal. Reach them through Röhm. |
| Kyle Farh (Illumina AI Lab) | Genomics / Perturb-seq consortium; not a buyer of small-molecule pharmacology data. |
| Jason Kelly (Ginkgo) | Competitor (Ginkgo Datapoints), per the brief. |

## Next levers (to reach pharma by name)

1. **Lilly TuneLab people.** TuneLab partners announced their deals on X, but the TuneLab leads at Lilly did not post.
   Search the web or LinkedIn for "Lilly TuneLab" plus head, director or partnerships, then check each name on X.
2. **The brief's pharma list on LinkedIn, not X.** For example, GSK head of AI/ML data partnerships, AZ Data Science &
   AI, Takeda data partnerships. X activity in this niche is thin; on X, pharma speaks through company accounts.
3. **Reply threads of the top leads.** The single demand post (Alfa) was a reply. Opening the post pages of leads 1–10
   (about 20 permalinks, well inside the read budget) would surface who asks them for data.
4. **Readout.** Once the assay readout is known, rerun F5 with that endpoint's own vocabulary. It decides the fit for
   leads 2, 10 and 12.

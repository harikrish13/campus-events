# Independent AI reviews (raw)

Unedited reviews from ChatGPT (GPT-6.2), kept as evidence. Each was dispositioned by Claude and decided by Hari; see `../decision-log.md` and `../iteration-log.md`.

| File | Reviewed | Disposition | Hari's decision |
|---|---|---|---|
| P002_chatgpt_plan_critique.md | Initial plan (29 Nov) | P003 | D-008 – D-012 |
| P005_chatgpt_spec_review.md | Spec v1.0: plan, requirements, stories, personas, decision log | P006 | P007 (1A–7A), D-015 – D-022 |
| P008_chatgpt_design_review.md | architecture.md, security.md, CLAUDE.md v1.0 | P010 | P011 (1A–4A), D-023 – D-027 |
| P015_chatgpt_migration1_review.md | Migration 1 SQL, pgTAP tests, seed (3 Dec) — approve with fixes, 8.6/10 | [P016_claude_disposition_migration1.md](P016_claude_disposition_migration1.md) (Claude Code; findings reproduced locally) | Approved in the P017 prompt (1A + RESTRICT on reported comments, 2A, 3, 4, 5), D-035 – D-040 |

Note: ChatGPT labelled its own reviews with suggested IDs ("P002", "P005", "P009"). The project log renumbers them to its own sequence; the design review is **P008**.

P002–P008 are historical: every finding has been dispositioned and applied (or deliberately rejected). P015 was dispositioned in P016 and approved by Hari. Its "Now" fixes are built in P017 (corrective migration 2); the rest are scheduled with their feature migrations (D-039).

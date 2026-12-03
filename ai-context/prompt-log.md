# Prompt Log

One entry per AI interaction. Screenshots live in `screenshots/<phase>/` named `P0xx_<tool>_<topic>.png`.

| ID | Date | Tool / model | Phase | Objective | Outcome / decision | Files | Tests | Commit | Screenshot |
|---|---|---|---|---|---|---|---|---|---|
| P001 | Nov 29 | Claude (Opus 5.5), chat + voice | Planning | Ideate app, scope, roles, features | Scope agreed; see D-001–D-007 | — | — | — | [Hari to add] |
| P002 | Nov 29 | ChatGPT (GPT-6.2) | Planning | Critique initial plan | P0/P1/P2, security gaps, timeline | — | — | — | [Hari to add] |
| P003 | Nov 29 | Claude (Opus 5.5) | Planning | Counter-review of P002 | Accept ~80%, 4 pushbacks | — | — | — | [Hari to add] |
| P004 | Nov 30 | Claude (Opus 5.5) + web search | Requirements | Write plan, requirements, personas, stories; verify SMTP + domain facts | Spec v1.0 | docs/*, decision-log | — | — | [Hari to add] |
| P005 | Nov 30 | ChatGPT (GPT-6.2) | Requirements | Independent spec review | Conditional approval, 8.4/10 | — | — | — | [Hari to add] |
| P006 | Nov 30 | Claude (Opus 5.5) | Requirements | Disposition of P005 | Accept most; 2 pushbacks; 7 decisions for Hari | — | — | — | [Hari to add] |
| P007 | Nov 30 | Human (Hari) | Requirements | Decide 1A–7A | Approved; spec v1.1 written | docs/*, ai-context/* | — | spec baseline commit | [Hari to add] |
| P008 | Nov 30 | ChatGPT (GPT-6.2) | Design | Independent architecture/security/CLAUDE.md review (ChatGPT labelled it "P009") | Conditional approval, 8.8/10; 27 findings | — | — | — | [Hari to add] |
| P009 | Nov 30 | Claude Code (Opus 5.5, High) | Implementation | Scaffolding plan | Not executed. Seeded as pending by the planning chat (Claude) on Nov 30; that prompt was never run. Scaffolding done as P012. | — | — | — | [Hari to add] |
| P010 | Nov 30 | Claude (Opus 5.5) | Design | Disposition of P008 | Accept most; 4 simplifications; 4 decisions for Hari | — | — | — | [Hari to add] |
| P011 | Nov 30 | Human (Hari) | Design | Decide 1A–4A | Approved; architecture/security/CLAUDE.md v1.1 | architecture.md, security.md, CLAUDE.md, docs/requirements.md, docs/traceability-matrix.md | — | [pending] | [Hari to add] |
| P012 | Dec 3 | Claude Code (Opus 5.5) | Implementation | Scaffolding + local env (no SQL): plan → Hari approved 1A 2A 3A + 2 additions → build | Next.js 16.5 + TS strict + Tailwind 4 + shadcn/ui (Radix); @supabase/ssr server/browser/proxy clients; Supabase CLI 3.5.0 devDep, local stack + Mailpit v1.31.3 running; local auth confirm-email ON (verified), min password 8 (**not yet verified**), redirects = localhost:3000; CI workflow; key naming → publishable/secret. Caught tool defaults conflicting with spec (see iteration-log P012). **Limitations:** no matrix test (T-*) run yet — smoke tests only; route protection/redirects deferred to auth task; `cacheComponents: false` pending Hari's confirmation; push blocked until the GitHub credential has `workflow` scope | package.json, package-lock.json, next.config.ts, tsconfig.json, eslint.config.mjs, components.json, vitest.config.mts, playwright.config.ts, .gitignore, .env.example, .github/workflows/ci.yml, src/{app,components,lib,proxy.ts,types}, supabase/config.jsonc, tests/{unit,e2e}, CLAUDE.md (Commands), architecture.md, security.md §6, ai-context/iteration-log.md | lint ✓ · typecheck ✓ · build ✓ · Vitest 4/4 ✓ · Playwright 1/1 ✓ · Mailpit + auth settings checked · SQL tests: n/a (no SQL) | 6394445 | [Hari to add] |

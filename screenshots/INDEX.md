# CampusPulse — screenshots

**Start here:** `00-highlights/` has the 28 most important screenshots, with their own README.
Live app: https://campus-events-eosin.vercel.app · Prompt IDs (P0xx) match `ai-context/prompt-log.md`; decisions (D-0xx) match `ai-context/decision-log.md`.

| Folder | Count | Contents |
|---|---|---|
| 00-highlights | 28 | Best evidence: AI process, testing, review, deployment, final app |
| 01-planning | 8 | Planning chat (Claude, claude.ai): P001 "Let's make a plan before we start" and the voice ideation (2), P003 counter-review of ChatGPT's critique (accept ~80 %, push back on 4 points), P006 disposition of the P005 review (admits marking decisions approved before Hari did). ChatGPT reviews: P002 plan critique (2), P005 spec review (8.4/10), P008 design review (8.8/10 — ChatGPT labelled it "P009", renumbered to the log's sequence). Other planning prompts (P004, P007, P009–P011) have no screenshot; the raw review texts are in `ai-context/reviews/` |
| 04-implementation | 96 | Every Claude Code build round, P012–P027 |
| 05-testing | 11 | Red/green test runs, mutation testing, CI, E2E debugging |
| 06-deployment | 14 | P028: Supabase, Vercel, hosted security checks, issues found and fixed |
| 07-final-app | 10 | The live app after the P029 visual refresh |

Files for P017–P027 are grouped by prompt range (for example `P018-019_…`); the exact prompt for each round is in `prompt-log.md`.

## Excluded on purpose
- Any screenshot where an API key or `.env.local` value was readable (keys were rotated).
- Chat screenshots showing unrelated personal chat titles (privacy), and the Profile page with a real email.
- Phone photos of the monitor, and duplicates.

---

# Detail: P012–P016 (curated earlier)
## 04-implementation

### Environment setup
| File | Shows |
|---|---|
| setup_01_specs_in_vscode_claude_code.png | Spec files in the repo; Claude Code panel open in VS Code |
| setup_02_gitignore_and_git_init.png | `.gitignore` created, `git init`, 18 spec files staged |
| setup_03_docker_download.png | Docker Desktop download (needed for local Supabase) |
| setup_04_docker_engine_running.png | Docker engine running |

### P012 — Scaffolding (Claude Code)
| File | Shows |
|---|---|
| P012_01_plan_decisions_and_hari_approval.png | Claude Code's plan decisions (CLI install, CI, orphan P009) and Hari's "1A 2A 3A" approval |
| P012_02_execution_types_lint.png | Execution after approval: DB types generated, lint running |
| P012_03_permission_prompt_before_build.png | Human-in-the-loop: approval prompt before `npm run build` |
| P012_04_hari_push_instruction_D028.png | Hari's mid-task instruction to push regularly (D-028) and the agent's acknowledgement |
| P012_05_followup_decisions_cache_stack.png | Agent flags Next.js Cache Components conflicting with architecture §4.8; asks instead of changing the spec |

### P013 — Migration 1 plan
| File | Shows |
|---|---|
| P013_01_hari_decisions_D029-D032.png | Plan decisions (rsu.edu replaced, no seed passwords, scope split) and Hari's reply |

### P014 — Migration 1 build (test-first)
| File | Shows |
|---|---|
| P014_01_tests_written_first.png | SQL test files written before any migration exists |
| P014_02_ai_fixes_own_test_plan_miscount.png | Agent corrects its own `plan(28)` → `plan(29)` before running |
| P014_04_migration_written_691_lines.png | Migration file written (691 lines) |
| P014_05_migration_start_closed_default_privileges.png | "Start closed": default privileges revoked; `private` schema outside the API |
| P014_06_ai_fixes_comment_section_ref.png | Agent fixes a wrong section reference in its own comment |
| P014_07_seed_write.png | Seed file written |
| P014_08_seed_synthetic_no_passwords_D029_D030.png | Seed header: synthetic data only, NO PASSWORDS, `riverside-state.example` |
| P014_09_hari_encoding_request_queued.png | Hari notices "UTF-8 with BOM" in the status bar and asks for a fix |
| P014_10_encoding_check_and_scope_comment.png | Agent acts on the request: BOM check + default-privileges scope comment |
| P014_11_no_bom_verified.png | First bytes `2D 2D 20` — no BOM; test run starts |
| P014_14_hari_questions_mutation_ai_admits_mislabel.png | Hari questions why control tests failed; agent admits its mutation removed 4 conditions, not 1 |
| P014_20_hari_decisions_reply_id_clash.png | Hari's decisions on the P014 report; agent mislabels the round as P015 (later corrected) |
| P014_21_decisions_done_D033_D034_precise_mutation.png | Decisions applied: precise mutation fails exactly 5 negatives; D-033/D-034; `.claude/` handling |

### P015 — Independent review of migration 1 (ChatGPT)
| File | Shows |
|---|---|
| P015_00_review_started_instant_model.png | Review started (note: fast "Instant" model used) |
| P015_01_prompt_with_5_sql_files.png | Review prompt with all 5 SQL files attached |
| P015_02_controls_implemented_correctly.png | Controls the reviewer confirmed correct, with line numbers |
| P015_03_M1-01_cascade_finding.png | Finding M1-01: cascading comment deletion (High) |
| P015_04_M1-08_demo_account_finding.png | Finding M1-08: demo accounts recoverable via real mailboxes |
| P015_07_verdict_approve_with_fixes.png | Verdict: APPROVE WITH FIXES; not approved for public deployment |

### P016 — Disposition (Claude Code), with claims reproduced
| File | Shows |
|---|---|
| P016_01_prompt.png | Hari's disposition prompt |
| P016_02a_probe_script.png | Probe script that reproduces each review claim in a rolled-back transaction |
| P016_02b_probe_results_claims_reproduced.png | Results: `anon` can run new functions; infinity dates and whitespace titles accepted; missing status row allows writes; report receipt leak; email local part exposed |
| P016_03a_ai_admits_flawed_probe.png | Agent notices its first probe was invalid and re-runs it |
| P016_03b_cascade_proof_rows_1_to_0.png | Proof: cross-event reply accepted; deleting a question deletes another user's comment (1 → 0) |
| P016_04_reproduced_disposition_proposed.png | All checkable findings reproduced; disposition written as PROPOSED |
| P016_05a_disposition_file.png | Disposition file: how findings were checked + table |
| P016_05b_disposition_table.png | Rendered disposition table (M1-01 – M1-04); full table in `ai-context/reviews/` |
| P016_06_decisions_for_hari.png | Deferred items and the 5 decisions put to Hari |

## 05-testing
| File | Shows |
|---|---|
| P014_03a_red_as_expected_status.png | Agent confirms red before migration: 75 planned, 0 run |
| P014_03b_tests_red_before_migration_0_of_75.png | Full red output: relation does not exist, Result: FAIL |
| P014_10_db_reset_ok.png | Migration + seed applied (`reset exit: 0`) |
| P014_12_tests_green_75_of_75.png | Files=3, Tests=75, Result: PASS |
| P014_13_mutation_check_4_breakages.png | Mutation testing: 4 deliberate breakages each fail the right tests; schema restored |
| P014_17_api_signup_rejected_and_iteration_log.png | Direct Auth API signup with gmail.com rejected by the DB trigger; "AI mistakes caught" logged |
| P014_18_ci_green_3_pushes_and_final_report.png | GitHub Actions: 3 pushes green; start of the P014 final report |


# Detail: P028 deployment (06-deployment)
| File | Shows |
|---|---|
| P028_01_supabase_new_project.png | Hosted Supabase project created |
| P028_02_supabase_cli_login.png | CLI login before linking |
| P028_03_vercel_import_repo.png | Repo imported into Vercel |
| P028_04_vercel_project_settings.png | Vercel project settings |
| P028_05_vercel_env_vars_masked.png | Only the 3 needed env vars, values hidden |
| P028_06_vercel_no_supabase_integration.png | Optional Supabase integration skipped (no service key in the app) |
| P028_07_db_push_10_migrations_seed.png | 10 migrations plus the seed applied to the hosted DB |
| P028_08_hosted_security_checks.png | Read-only checks: RLS on every table, no `anon` grants, private bucket |
| P028_09_vercel_deployed_to_production.png | Production deploy succeeded |
| P028_10_remote_pgtap_stop_after_attempts.png | Hosted pgTAP failed twice; Claude Code stopped instead of guessing a third fix (replaced by read-only catalog checks, D-080) |
| P028_11_redirect_urls_found_4_wildcards_removed.png | 4 wildcard Redirect URLs found and removed |
| P028_12_phone_vercel_wall_found_fixed_standard_protection.png | Phone test hit a Vercel login wall; fixed with Standard Protection |
| P028_13_confirm_email_on.png | Confirm email on, anonymous sign-ins off |
| P028_14_hosted_demo_users.png | 6 synthetic demo users on the hosted project |

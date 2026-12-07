# CampusPulse — key screenshots

The most important evidence, curated from about 120 screenshots. Prompt IDs (P0xx) match `ai-context/prompt-log.md`.
Live app: https://campus-events-eosin.vercel.app

## 1. Build and AI-assisted process
| File | Shows |
|---|---|
| 01_specs_in_repo_claude_code.png | Specs in the repo; Claude Code in VS Code |
| 02_P012_plan_first_hari_approval.png | Plan first: Claude Code proposes decisions, Hari approves |
| 03_P012_human_in_loop_permission.png | Human in the loop: permission prompt before a build |
| 04_P012_ai_flags_spec_conflict.png | The AI flags a conflict with the architecture instead of changing the spec |
| 05_P014_tests_written_first.png | SQL tests written before the migration exists |
| 06_P014_hari_catches_ai_mistake.png | Hari questions a result; the AI admits a mislabelled mutation test |

## 2. Testing and independent review
| File | Shows |
|---|---|
| 01_P014_red_before_migration.png | Red: 0 of 75 tests pass before the migration |
| 02_P014_green_75_of_75.png | Green: 75/75 after the migration |
| 03_P014_mutation_testing.png | Mutation testing: deliberate breakages are caught |
| 04_P014_non_edu_signup_rejected.png | A gmail.com signup is rejected by the database trigger |
| 05_P014_ci_green.png | GitHub Actions CI passing |
| 06_P015_chatgpt_review_prompt.png | Independent ChatGPT review of the migrations |
| 07_P015_review_high_finding.png | A High finding from the review |
| 08_P015_verdict.png | Verdict: approve with fixes |
| 09_P016_finding_reproduced.png | The finding reproduced with a probe before fixing |
| 10_P016_disposition_table.png | Disposition of every review finding |

## 3. Deployment
| File | Shows |
|---|---|
| 01_P028_supabase_confirm_email_on.png | Hosted Supabase: confirm email on, anonymous sign-ins off |
| 02_P028_hosted_seeded_demo_users.png | Hosted project with the 6 synthetic demo users |

## 4. Final app (live site, after the P029 visual refresh)
| File | Shows |
|---|---|
| 01_login.png | Public login page with the disclaimer |
| 02_signup.png | Signup with university email and an 8-character minimum |
| 03_reset_password.png | Password reset request |
| 04_feed_desktop.png | Feed: 3-column grid, colour-coded visibility tags, active nav |
| 05_explore_search.png | Explore: search, category and date filters |
| 06_event_detail.png | Event detail: directions, join online, Q&A |
| 07_saved.png | Saved events |
| 08_create_event_ai_disclosure.png | Create event: AI flyer autofill with the data-use disclosure |
| 09_create_event_campus_map.png | Campus map pin picker and timezone note |
| 10_mobile_feed.png | Responsive mobile layout with the bottom tab bar |

## Left out on purpose
Screenshots showing `.env` files or keys, personal information (Profile with a real email), configuration states that were later fixed, and phone photos.

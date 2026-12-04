# **P021 — Independent Security Review: Migration 4**

**Date:** December 4, 2026\
**Scope:** Host application decisions and privileged moderation RPCs.

Reviewed the attached migration and all 54 assertions in `host_moderation_test.sql`. The reported 309/309 passing assertions, concurrency test and mutation check are treated as developer-provided execution evidence.

## **1. Security assessment**

| Review area                            | Result                                          |
| -------------------------------------- | ----------------------------------------------- |
| Direct privilege escalation            | No obvious bypass identified                    |
| SECURITY DEFINER and search_path       | Pass                                            |
| Explicit EXECUTE grants                | Pass                                            |
| Authorization before status disclosure | Pass, except lock-related side channel          |
| Self-approval and self-moderation      | Pass                                            |
| Cross-university authorization         | Pass                                            |
| Admin-owned content protection         | Pass                                            |
| Transaction atomicity                  | Pass by inspection                              |
| Concurrent moderation transitions      | Correct locking design; additional tests needed |

All three functions use an empty search path, schema-qualified application objects and explicit execution grants. Approval grants only the host role. Status changes, role grants and audit records occur within the same transaction.&#x20;

20261204063226_host_applications_and_moderation.sql

20261204063226_host_applications_and_moderation.sql



## **2. Confirmed defects**

| ID / Severity      | Finding and minimal fix                                                                                                                                                                                                                                                                                                                                                                                       |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **M4-01 — Medium** | **Unauthorized row locking.** Lines 58, 107, 163–178 acquire row locks before checking the caller's moderator role and university. An unauthorized authenticated user could encounter lock-dependent delays, potentially revealing target existence or interfering with legitimate moderation. **Fix:** include authorization predicates in the locking query and retain the subsequent authorization checks. |
| **M4-02 — Low**    | **NULL target bypasses input validation.** Lines 153–158 use `NOT IN`, which does not reject SQL NULL. A NULL target falls through to the comment branch and can moderate a comment if the caller is otherwise authorized. **Fix:** explicitly reject NULL for both `p_target` and `p_action`.                                                                                                                |



20261204063226_host_applications_and_moderation.sql

&#x20;These findings do not demonstrate unauthorized role assignment or moderation.



## **3. Hardening recommendations**

| ID / Severity   | Finding and minimal fix                                                                                                                                                                                                                                                   |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **M4-03 — Low** | **Authorization freshness.** Lines 52–58, 103–107 and 159–178 check `can_write()` before potentially waiting for a lock. Recheck it after acquiring the lock to reduce the risk of acting after concurrent suspension.                                                    |
| **M4-04 — Low** | **Concurrent moderation verification.** Lines 163–209 correctly serialize changes to the same target. Under READ COMMITTED, a restore following a committed removal should fail. Add a two-session test to verify this behavior rather than relying solely on inspection. |

The implementation substantially satisfies the privileged-function requirements in security.md §5 and the architecture's authorization model.&#x20;

[image](https://www.google.com/s2/favicons?domain=https://raw.githubusercontent.com\&sz=32)

GitHub+1



## **4. Missing regression tests**

| Severity | Additional test                                                        | Existing test reference |
| -------- | ---------------------------------------------------------------------- | ----------------------- |
| Medium   | Concurrent approve versus reject                                       | L112–168                |
| Medium   | Concurrent remove versus restore, for events and comments              | L221–259                |
| Medium   | Unauthorized caller targets a locked row                               | L171–218                |
| Medium   | Self-rejection and unauthorized rejection, including suspended callers | L171–218                |
| Medium   | Cross-university, self-owned and admin-owned comment moderation        | L262–295                |
| Low      | NULL target/action and unverified moderator                            | L221–295                |
| Low      | Forced audit insertion failure rolls back status and role changes      | L119–133                |

The existing tests provide strong positive and negative controls, particularly the final-state checks and exact audit-record assertions.&#x20;

host_moderation_test.sql



## **5. Verdict**

# **APPROVE WITH FIXES**

0 critical · 0 high · 1 medium and 1 low confirmed defect

Migration 4 is structurally sound. Correct M4-01 and M4-02, add the targeted concurrency and authorization tests, and continue development. No architectural redesign is necessary.

**Review limitations:** Static review only. Both SQL attachments and the public specifications were inspected. The concurrency script was not attached, reported test results were not independently reproduced, and no files were modified.
# **P015 — Independent Security Review of CampusPulse Migration 1**

**Reviewer:** ChatGPT (GPT-6.2)\
**Date:** December 3, 2026\
**Review type:** Static SQL security audit, specification compliance and adversarial test coverage review

## **1. Review scope**

I reviewed the five supplied SQL files and accessed the revised specifications from your public GitHub repository.

| File                             | Lines reviewed |
| -------------------------------- | -------------- |
| `20261203061930_init_schema.sql` | 696            |
| `auth_test.sql`                  | 177            |
| `isolation_test.sql`             | 142            |
| `security_test.sql`              | 183            |
| `seed.sql`                       | 129            |
| **Total SQL**                    | **1,327**      |

Specification baseline:

- [architecture.md v1.1](https://github.com/harikrish13/campus-events/blob/main/architecture.md?utm_source=chatgpt.com)
- [security.md v1.1](https://github.com/harikrish13/campus-events/blob/main/security.md?utm_source=chatgpt.com)
- [requirements.md v1.2](https://github.com/harikrish13/campus-events/blob/main/docs/requirements.md?utm_source=chatgpt.com)

I have treated the reported 75/75 passing pgTAP tests, successful mutation checks and direct Auth API rejection as developer-provided execution evidence. I have not independently rerun those tests.

I have also distinguished intentionally deferred functionality under D-031 from defects in the implemented migration. Missing future functionality is not automatically a Migration 1 failure.

## **2. Existing test coverage**

Reported pgTAP results

## **75/75**

100% of existing assertions passed

Authentication

29/29

Isolation

17/17

Security

29/29

Passing assertions do not establish complete security coverage.

## **3. Controls implemented correctly**

Migration 1 represents a substantial improvement over the original architecture reviewed earlier.

| Security control                                     | Static review result | Migration lines |
| ---------------------------------------------------- | -------------------- | --------------- |
| Exact-domain signup validation                       | Correct              | 361–390         |
| Email-change university validation                   | Correct              | 380–386         |
| Continuous membership revalidation                   | Correct              | 133–148         |
| Verified membership across event visibility branches | Correct              | 336–353         |
| Separate suspension data                             | Correct              | 96–111          |
| Protected event ownership columns                    | Correct              | 488–492         |
| Protected comment metadata                           | Correct              | 494–497         |
| Composite host/university foreign key                | Correct              | 237–238         |
| Composite role/university foreign key                | Correct              | 121–123         |
| Report target foreign keys                           | Correct              | 276–287         |
| Exactly one report target                            | Correct              | 284             |
| Irreversible event cancellation                      | Correct              | 419–444         |
| Restricted trigger execution privileges              | Correct              | 450–468         |
| RLS enabled on all 18 application tables             | Correct              | 514–531         |
| No direct role assignment grants                     | Correct              | 483             |
| No direct audit-log mutation grants                  | Correct              | 483             |
| Separate daily and burst quota structures            | Correct foundation   | 305–325         |

The implementation avoids the previously identified transaction-local authorization flag problem. Explicit column grants are a stronger and more maintainable solution.

I did not identify an obvious direct path for an ordinary authenticated student to assign themselves an administrator role through the existing table grants.

However, there are several authorization, data-integrity and test-coverage issues that remain.

# **4. Security findings**

The following findings use new identifiers (`M1-01` onward) so they can be tracked independently from the previous architecture review.

## **M1-01 — Cross-event comment deletion through cascading foreign keys**



High

Deferred feature interaction



**References:** Migration lines 243–251, 494–497, 599–608.

The `parent_comment_id` foreign key uses `ON DELETE CASCADE`, but the same-event relationship and host-only reply restrictions have not yet been implemented.

PostgreSQL referential actions can delete dependent rows without applying the ordinary caller's RLS DELETE restrictions to those rows.

Currently, the schema permits invalid cross-event parent relationships. Deleting a parent comment can consequently delete dependent comments belonging to other authors or events.

Even after the planned reply-validation trigger is implemented, deleting a student's question will delete the host's reply and associated reports.

**Minimal fix:**

- Implement the planned same-event, one-level, host-only reply validation before enabling comments.
- Explicitly decide whether deleting a question should also delete another author's reply.
- Prefer soft deletion or `ON DELETE RESTRICT` if replies and moderation evidence must be preserved.

**Required test:** Attempt to create a cross-event reply, then verify that deleting a question cannot unexpectedly delete protected content.

This is partly a known D-031 deferral, but the cascading deletion behavior deserves a separate design decision.

## **M1-02 — Following users who are not approved hosts**



Medium

Confirmed logic gap



**References:** Migration lines 268–274, 502–503, 627–633; FR-21.

The `host_follows` table references `profiles`, while the INSERT policy only verifies the follower's identity and write eligibility.

```
with check (
    follower_id = auth.uid()
    and private.can_write()
);
```

Nothing verifies that the target holds the host role.

Consequently, a verified student can create a follow relationship with another ordinary student or an unverified profile.

This contradicts the host-following behavior specified by FR-21.&#x20;

[image](https://www.google.com/s2/favicons?domain=https://github.com\&sz=32)

GitHub



**Minimal fix:** Add a narrowly scoped helper that checks whether the target profile belongs to a verified member holding the host role. Use it in the INSERT policy.

Do not reuse `has_role()` directly for this purpose: that function checks the current caller, not an arbitrary target user.

**Required tests:**

- Follow an approved host: succeeds.
- Follow an ordinary student: rejected.
- Follow an unverified host: rejected.
- Follow yourself: rejected.
- Duplicate follow: rejected.

## **M1-03 — Report target identifiers survive visibility changes**



Medium

Specification ambiguity



**References:** Migration lines 276–287, 635–653; security.md §3, §4; FR-36.

The report SELECT policy allows reporters to read their own reports as long as they remain verified members.

```
reporter_id = auth.uid()
and private.is_active_member()
```

It does not require continued visibility of the reported event or comment.

Consider a user from Riverside State who reports an open UNC Charlotte event. If the host subsequently changes the event to campus-only, the reporter loses access to the event but retains access to the report containing its identifier and report status.

This does **not** expose the event description or meeting URL directly. However, report status can disclose subsequent moderation activity concerning content the user can no longer access.

There is a specification tension here: the security matrix explicitly permits users to read their own reports, while the broader isolation principle restricts access to related event data.&#x20;

[image](https://www.google.com/s2/favicons?domain=https://github.com\&sz=32)

GitHub



**Minimal fix:** Decide whether historical report receipts are an intentional exception.

If strict isolation is required, apply current target visibility to the reporter branch. Otherwise, document the limited metadata exception.

**Required test:** Report an open event, change it to campus-only, and verify the approved report-visibility behavior.

## **M1-04 — Foreign-key existence oracle through deferred reply validation**



Medium

Deferred control



**References:** Migration lines 247, 495, 599–601.

A caller can supply `parent_comment_id` when inserting a comment.

The INSERT policy validates the new comment's event but does not validate whether the parent comment is visible to the caller.

PostgreSQL foreign-key integrity checks are not restricted by ordinary row visibility.

Until the planned reply trigger exists, a caller may distinguish an existing but inaccessible parent comment from a nonexistent parent comment through different insertion outcomes.

This is a limited information-disclosure issue requiring knowledge of a candidate comment UUID. It is not a general ability to enumerate all private comments.

**Minimal fix:** Implement parent authorization before foreign-key validation can expose different outcomes. Require the parent to be visible, top-level, on the same event and eligible for a host reply.

Use a consistent error message for invalid or inaccessible parents.

**Required test:** An inaccessible parent UUID and a nonexistent parent UUID should both produce the same application-level rejection.

## **M1-05 — Public function default privileges are not fully revoked**



Medium

Confirmed hardening gap



**References:** Migration lines 22–42, 450–468.

The migration correctly removes Supabase-specific default function grants from `anon` and `authenticated`.

```
alter default privileges in schema public
revoke all on functions from anon, authenticated;
```

However, PostgreSQL normally grants function execution to the pseudo-role `PUBLIC` by default.

Revoking privileges from `anon` and `authenticated` does not remove privileges inherited through `PUBLIC`.

All nine existing private functions are explicitly revoked from `PUBLIC`, so I do not consider this a demonstrated exposure of those functions.

The risk concerns future migrations, particularly the upcoming privileged moderation RPCs.

**Minimal fix:** Revoke the global default function execution privilege from `PUBLIC` for the migration owner.

```
alter default privileges for role postgres
revoke execute on functions from public;
```

A schema-specific default revoke alone cannot cancel a global default grant. Continue explicitly revoking execution privileges on every new privileged function.

**Required test:** Create a temporary test function under the migration owner's default privileges and verify that neither API role receives unintended execution access.

## **M1-06 — Missing account-status row fails open**



Medium

Defense-in-depth gap



**References:** Migration lines 106–111, 150–167, 413–414.

The suspension helper uses:

```
select coalesce(
    (
        select s.suspended_at is not null
        from public.account_status s
        where s.user_id = auth.uid()
    ),
    false
);
```

If the account-status row is missing, the user is treated as not suspended.

The signup trigger creates the account-status row, and ordinary users cannot delete it. Therefore, this is not currently an ordinary-user suspension bypass.

However, a future administrative operation, faulty migration or data repair could remove the row and unintentionally enable writes.

**Minimal fix:** Make `can_write()` require an existing account-status row whose `suspended_at` is null.

A missing security record should deny writes rather than authorize them.

**Required test:** A verified profile with no account-status row cannot create or modify application data.

## **M1-07 — Admin override has broader semantics than its function name suggests**



Medium

Future privilege risk



**References:** Migration lines 169–181, 350, 582.

The helper:

```
private.has_role(r, uni)
```

returns true whenever the caller is an administrator, regardless of the requested role or university.

This is consistent with the current specification that administrators inherit application capabilities. It is not itself an unauthorized privilege escalation.

The concern is future reuse. A privileged function may call `has_role('moderator', ...)` expecting an exact role check, when the function actually implements role-or-admin authorization.

Likewise, it must not be used to determine the exact role of a target account.

**Minimal fix:** Document the override explicitly at every privileged call site, or separate exact-role checking from role-or-admin checking.

**Required tests:** Cover administrator, moderator, host, student, suspended privileged user and unverified privileged user independently.

The future `suspend_user()` and `set_moderator()` functions particularly need this distinction.

## **M1-08 — Publicly documented demo administrator recovery risk**



High if deployed

Deployment gate



**References:** `seed.sql` lines 8–11, 35–50, 60–69; architecture.md §6.

The seed creates pre-verified privileged accounts using addresses under the real `charlotte.edu` domain, including:

```
cp-demo-admin@charlotte.edu
cp-demo-moderator@charlotte.edu
```

The seed contains no passwords, which is good.

However, an account with no initial password is not necessarily inaccessible through password recovery or passwordless authentication.

If one of these addresses belongs to a real mailbox, or is assigned later, its owner could potentially obtain access to the corresponding demo account through an enabled authentication flow.

This is not an issue for an isolated local Mailpit environment. It becomes a significant risk if the same seed is used in a deployed environment with real SMTP.

**Minimal fix:**

- Keep the existing seed local-only.
- Provision deployed privileged demo accounts using mailboxes you actually control.
- Set strong, unique passwords privately.
- Review password recovery, OTP and passwordless sign-in behavior before deployment.

**Required test:** Confirm that no publicly documented privileged demo identity can be recovered through an uncontrolled mailbox.

The deployed seed must not be considered safe merely because passwords are absent from Git.

## **M1-09 — Display-name fallback can expose email local parts**



Medium

Privacy gap



**References:** Migration lines 408–413, 541–543; `auth_test.sql` lines 83–85.

If signup metadata does not contain a display name, the trigger uses the email local part.

```
v_name := left(split_part(new.email, '@', 1), 50);
```

Every verified member can read every public profile, including profiles belonging to other universities.

University email local parts can contain names, institutional usernames or identifiers. Combining that information with the university and its approved domains may allow another member to infer the user's email address.

The test suite explicitly verifies this fallback, so this is intentional implementation behavior rather than an accidental test failure.

**Minimal fix:** Require a user-selected display name or use a neutral generated alias when none is supplied.

Global visibility of explicitly public profile fields is consistent with security.md v1.1. I would not restrict all cross-university profile access without revising that specification.

## **M1-10 — Timestamp constraints permit infinite dates**



Medium

Confirmed constraint gap



**References:** Migration lines 221–222, 234; architecture.md §4.9.

PostgreSQL supports special timestamp values including `infinity` and `-infinity`.

The existing constraint only requires:

```
check (ends_at > starts_at)
```

An event with a finite start time and an infinite end time can satisfy that condition.

Such an event could remain ongoing indefinitely and cause problems in feed filtering, date formatting, deduplication and application validation.

**Minimal fix:** Add finite-value constraints to both timestamps.

```
check (
    isfinite(starts_at)
    and isfinite(ends_at)
)
```

Do not introduce an arbitrary maximum event duration unless that product requirement is approved.

**Required test:** Reject infinite start and end timestamps while accepting valid finite dates.

## **M1-11 — HTTPS prefix validation is not complete URL validation**



Low

Validation hardening



**References:** Migration lines 206, 227; architecture.md §4.9.

The URL checks require an HTTPS prefix followed by non-whitespace characters.

```
'^https://[^[:space:]]+$'
```

This is stronger than the prefix-only requirement in architecture §4.9, but it does not establish that the value is a syntactically valid URL with a valid hostname.

Malformed URLs can still pass the database constraint.

I did not identify a direct JavaScript-scheme XSS bypass through this constraint. The concern is malformed data and inconsistent validation between PostgreSQL and the application.

**Minimal fix:** Require a valid host component in the database's basic URL check and perform full URL parsing in the application.

If links are later fetched server-side, introduce separate SSRF controls. An HTTPS prefix alone would not be sufficient.

## **M1-12 — Blank-text checks accept some whitespace-only values**



Low

Confirmed constraint gap



**References:** Migration lines 100, 203–205, 218, 248, 281, 408.

PostgreSQL's default `btrim()` removes ordinary spaces, not every whitespace character.

For example, a string containing only tabs or newlines can satisfy:

```
btrim(body) <> ''
```

This permits effectively empty comments, event titles, report reasons and display names through direct database requests.

**Minimal fix:** Use a consistent non-whitespace check where meaningful text is required.

```
check (body ~ '[^[:space:]]')
```

Keep the existing maximum-length constraints.

**Required test:** Reject empty strings, spaces, tabs, newlines and mixed whitespace.

# **5. SECURITY DEFINER audit**

I reviewed all nine functions defined in the private schema.

| Function                     | Security mode | Authenticated EXECUTE | Assessment |
| ---------------------------- | ------------- | --------------------- | ---------- |
| `is_active_member()`         | Definer       | Yes                   | Correct    |
| `is_suspended()`             | Definer       | Yes                   | M1-06      |
| `can_write()`                | Definer       | Yes                   | M1-06      |
| `has_role()`                 | Definer       | Yes                   | M1-07      |
| `current_university()`       | Definer       | Yes                   | Acceptable |
| `can_view_event()`           | Definer       | Yes                   | Correct    |
| `enforce_university_email()` | Definer       | No                    | Correct    |
| `handle_new_user()`          | Definer       | No                    | M1-09      |
| `events_guard_status()`      | Invoker       | No                    | Correct    |

### **Search-path safety**

**All nine functions pin an empty search path.**

Application relations and custom function calls are schema-qualified. There is no dynamic SQL in the migration's functions.

I found no obvious search-path hijacking or SQL injection vulnerability in the supplied function bodies.

### **Function execution safety**

The six policy helpers are executable by `authenticated`, which is necessary for their current use in policies and defaults.

The three trigger functions correctly have their execution privileges revoked.

Importantly, granting SQL execution on a private-schema helper is not equivalent to exposing it as a PostgREST RPC. The private schema must remain outside the exposed API schemas.

That configuration is asserted in the migration comments, but the actual Supabase API configuration was not among the five attached files. I therefore cannot independently certify API non-exposure.

**Additional deployment verification:**

- Confirm `private` is not an exposed API schema.
- Confirm API roles cannot create objects in `private`.
- Confirm API roles cannot alter function ownership.
- Confirm function owners are trusted migration roles.
- Confirm future public RPCs explicitly revoke `PUBLIC` execution.

### **Trigger bypass assessment**

I did not find a direct trigger-disabling mechanism available through the supplied authenticated table grants.

The previous architecture's transaction-local authorization flag has been removed. The migration now uses protected-column grants and database defaults instead.

This resolves the principal trigger-bypass concern from the earlier review.

# **6. RLS policy audit**

The following is my static assessment of the implemented policies, not a record of independently executed tests.

| Table                | Read isolation              | Write authorization               |
| -------------------- | --------------------------- | --------------------------------- |
| `universities`       | Pass                        | Pass                              |
| `university_domains` | Pass                        | Pass                              |
| `categories`         | Pass                        | Pass                              |
| `profiles`           | Privacy concern             | Pass                              |
| `account_status`     | Pass                        | Pass                              |
| `user_roles`         | Pass                        | Pass                              |
| `host_applications`  | Pass                        | Pass                              |
| `events`             | Pass                        | Deferred validation               |
| `comments`           | Pass for direct reads       | Reply and cascade gaps            |
| `event_likes`        | Pass                        | Pass                              |
| `event_saves`        | Pass                        | Pass                              |
| `host_follows`       | Pass                        | Target validation gap             |
| `reports`            | Historical metadata concern | Pass for direct target visibility |
| `audit_log`          | Pass                        | Pass                              |
| `quota_limits`       | Pass                        | Pass                              |
| `quota_usage`        | Pass                        | Pass                              |
| `burst_usage`        | Pass                        | Pass                              |
| `blocked_terms`      | Pass                        | Pass                              |

### **Cross-university event isolation**

The central `can_view_event()` function is correctly structured:

```
Verified eligible member
AND (
    Normal visibility conditions
    OR event ownership
    OR authorized moderator/admin
)
```

The verified-member requirement applies to every branch. This resolves ARCH-01 from the previous review.

The existing comment, like and save SELECT policies reuse this helper. I found no obvious direct SELECT-policy bypass that exposes a campus-only event's title, description or meeting URL to an unrelated university member.

The remaining concerns are indirect relationships, historical report metadata and deferred features.

### **Suspension enforcement**

Every explicitly defined INSERT, UPDATE and DELETE policy includes `can_write()`.

This resolves the earlier inconsistency where suspended users could delete comments, likes, saves or follows.

However, the current tests do not exercise suspended users. The implementation looks correct by inspection, subject to M1-06, but FR-05 is not sufficiently verified.

### **Column-grant assessment**

The column grants are one of the strongest parts of this migration.

Ordinary authenticated users cannot directly supply or modify protected fields such as:

- Event owner, university, moderation state and deduplication key.
- Comment author, host-reply flag and moderation state.
- Host application status and decision metadata.
- Report author and status.
- User roles, suspension records and audit records.

The migration also avoids granting table-wide INSERT or UPDATE access to these protected tables.

I found no obvious direct column-grant escalation in the supplied statements. Effective inherited privileges still need broader testing.

# **7. Architecture §4.9 compliance**

I compared the migration against the actual enforcement matrix in architecture.md v1.1.&#x20;

[image](https://www.google.com/s2/favicons?domain=https://github.com\&sz=32)

GitHub



| Required invariant                         | Migration status              | Reference |
| ------------------------------------------ | ----------------------------- | --------- |
| Title maximum 120 characters               | Implemented                   | L218      |
| Description maximum 2,000 characters       | Implemented                   | L219      |
| Comment maximum 500 characters             | Implemented                   | L248      |
| Room note maximum 200 characters           | Implemented                   | L226      |
| Organization fields maximum 200 characters | Implemented                   | L203–204  |
| HTTPS-only links                           | Implemented; basic validation | L206, 227 |
| Valid enum values                          | Implemented                   | L48–54    |
| End after start                            | Implemented; finite-date gap  | L234      |
| Required physical-event coordinates        | Implemented                   | L235      |
| Required online-event URL                  | Implemented                   | L236      |
| Global latitude/longitude bounds           | Implemented                   | L224–225  |
| Pin inside university event area           | Deferred                      | D-031     |
| Category foreign key                       | Implemented                   | L220      |
| Parent comment existence                   | Implemented                   | L247      |
| Report target existence                    | Implemented                   | L279–280  |
| Exactly one report target                  | Implemented                   | L284      |
| Protected ownership fields                 | Implemented                   | L488–497  |
| Same-event host-only replies               | Deferred                      | D-031     |
| Flyer ownership and existence              | Deferred                      | D-031     |
| Daily quota enforcement                    | Deferred                      | D-031     |
| Burst quota enforcement                    | Deferred                      | D-031     |
| Duplicate-key computation                  | Deferred                      | D-031     |
| Unique duplicate-key index                 | Implemented                   | L665      |
| Blocked-word enforcement                   | Deferred                      | D-031     |

**Important distinction:** The existence of a unique deduplication index does not mean duplicate-event prevention currently works. Because `dedupe_key` is nullable and its computation is deferred, multiple otherwise identical events can currently be inserted.

Similarly, the existence of quota tables does not mean rate limiting is operational.

These controls must remain marked as pending until their feature migrations and tests are completed.

# **8. Test suite review**

The existing pgTAP tests are thoughtfully structured. They use transactions, rollback, controlled JWT claims, role switching and positive controls.

I particularly approve of checking the final database state after unauthorized UPDATE operations. PostgreSQL RLS can silently filter an UPDATE to zero rows, so expecting an exception for every unauthorized operation would be incorrect.

## **8.1&#x20;**`auth_test.sql`**&#x20;— 29 assertions**

**Strengths:** Domain rejection, alias acceptance, database-assigned university, unverified-member restrictions and continuous domain revalidation.

| Missing test                                          | Priority |
| ----------------------------------------------------- | -------- |
| Suspended verified member cannot update profile       | High     |
| Unverified moderator cannot access privileged records | High     |
| Domain removal blocks an existing host's writes       | High     |
| Missing account-status row denies writes              | Medium   |
| Oversized display-name metadata                       | Medium   |
| Whitespace-only display name                          | Low      |
| Actual Auth API email-change behavior                 | High     |
| Actual confirmation and password-recovery flows       | High     |

The tests directly manipulate `auth.users`, which is appropriate for database trigger testing. However, that is not equivalent to testing the complete GoTrue authentication lifecycle.

The actual Auth API rejection you reported is useful complementary evidence.

## **8.2&#x20;**`isolation_test.sql`**&#x20;— 17 assertions**

**Strengths:** Cross-university event visibility, comment isolation, meeting-link isolation, historical like isolation and unverified-host denial.

| Missing test                                                    | Priority |
| --------------------------------------------------------------- | -------- |
| Other-university moderator cannot see hidden campus events      | High     |
| Other-university moderator cannot read suspension records       | High     |
| Other-university moderator cannot read host applications        | High     |
| Other-university moderator cannot read audit records            | High     |
| Other-university user cannot read saved campus-only events      | High     |
| Global administrator can access authorized cross-campus records | High     |
| Hidden/removed comment visibility by role                       | High     |
| Report visibility after event visibility changes                | Medium   |
| Previously open event changed to campus-only                    | High     |
| Unverified moderator denied privileged event access             | High     |

The current suite uses an ordinary other-university student, but not an other-university moderator.

That is a significant omission because privileged cross-university access is one of the highest-risk authorization boundaries in CampusPulse.

## **8.3&#x20;**`security_test.sql`**&#x20;— 29 assertions**

**Strengths:** Event ownership protection, exact event INSERT/UPDATE column lists, irreversible cancellation, function search paths, trigger execution restrictions and account-status privacy.

| Missing test                                             | Priority |
| -------------------------------------------------------- | -------- |
| Ordinary student cannot publish events                   | High     |
| Suspended host cannot create/edit/cancel events          | High     |
| Suspended user cannot delete comments or social records  | High     |
| Student cannot grant themselves a role                   | High     |
| Student cannot alter suspension status                   | High     |
| Authenticated user cannot insert or modify audit records | High     |
| Comment author and event ID cannot be changed            | High     |
| Comment moderation and reply flag cannot be changed      | High     |
| Host application status cannot be supplied or modified   | High     |
| Report author and status cannot be supplied or modified  | High     |
| Exact authenticated function execution allow-list        | Medium   |
| Effective privileges inherited through `PUBLIC`          | Medium   |
| Constraint rejection tests                               | Medium   |
| Anonymous behavioral access tests                        | Medium   |

The existing column-grant tests inspect grants for the named `authenticated` role. Expand these to check effective privileges, including inherited permissions.

Useful PostgreSQL inspection functions include:

```
has_table_privilege(...)
has_column_privilege(...)
has_function_privilege(...)
has_schema_privilege(...)
```

These are particularly useful for detecting unexpected privilege inheritance.

### **Test documentation issue**

All three files state that they build their own fixtures without seed dependencies.

That is accurate with respect to `seed.sql`. However, they depend on reference data installed by Migration 1, including UNC Charlotte, approved domains and the Tech category.

This is perfectly reasonable. Clarify that the tests are independent of demo seed data but require the migrated reference data.

# **9. Minimum additional regression tests**

I recommend the following targeted additions before considering Migration 1's authorization layer verified.

These identifiers are proposed and should be reconciled with the existing traceability matrix.

**Additional regression checklist**

Proposed tests, not executed

# **0/31**

**Privilege escalation**

Student cannot insert a valid event

Student cannot insert/update/delete user_roles

Student cannot change account_status

Authenticated user cannot mutate audit_log

Host cannot change protected comment fields

Applicant cannot supply approved status

Reporter cannot supply actioned status

**Suspension**

Suspended host cannot create events

Suspended host cannot edit or cancel events

Suspended student cannot create comments

Suspended student cannot delete own comments

Suspended user cannot like/unlike or save/unsave

Suspended user cannot follow/unfollow

Suspended user retains authorized read access

Missing account_status denies writes

**Cross-university isolation**

Other-university moderator cannot read hidden campus events

Other-university moderator cannot read private account_status

Other-university moderator cannot read host applications

Other-university moderator cannot read audit_log

Other-university moderator cannot read campus reports

Administrator receives intended global read access

Unverified moderator receives no privileged data

Changing open event to campus-only revokes related access

**Integrity and permissions**

Reject invalid event timestamp values

Reject missing required coordinates or URL

Reject invalid category foreign key

Reject reports with zero or two targets

Reject duplicate reports and pending applications

Reject non-host follow targets

Verify effective privileges including PUBLIC

Verify exact private-function execution allow-list

I would prioritize these tests over adding dozens of redundant assertions simply to increase the reported test count.

A smaller suite covering every meaningful authorization boundary is more valuable than a larger suite repeatedly testing the same successful path.

# **10. Additional concerns for upcoming migrations**

These are not failures of Migration 1 because the corresponding features are explicitly deferred.

| Future feature               | Required security verification                                       |
| ---------------------------- | -------------------------------------------------------------------- |
| Host approval RPC            | Lock application row; prevent concurrent decisions and self-approval |
| Moderator assignment         | Prevent granting or removing administrator roles                     |
| Suspension RPC               | Prevent suspending admins; enforce moderator university scope        |
| Report auto-hide             | Serialize reporting and restoration per target                       |
| Report restoration           | Prevent removed content from being downgraded to hidden              |
| Flyer storage                | Verify ownership, existence and attachment/deletion concurrency      |
| Comment replies              | Same event, visible parent, one level, host-only                     |
| AI quotas                    | Atomic per-user and global consumption                               |
| Burst limits                 | Correct across midnight and concurrent requests                      |
| Duplicate detection          | Server-computed non-null key and unique-index enforcement            |
| Like counts                  | No aggregate leakage or direct count manipulation                    |
| Word filtering               | Enforce on direct INSERT and UPDATE                                  |
| Authentication configuration | Verify email confirmation, recovery, rate limits and redirects       |

One additional issue to resolve during quota implementation: the `quota_usage` table uses a calendar-day key, described as the university's local day.

For a global AI budget across universities in different time zones, define one canonical global reset boundary. Otherwise, different university-local dates could split the intended global allowance into multiple counters.

# **11. Findings summary**

Critical

# **0**

High

# **2**

Medium

# **8**

Low

# **2**

| ID    | Finding                             | Severity | Recommended timing        |
| ----- | ----------------------------------- | -------- | ------------------------- |
| M1-01 | Cascading comment deletion          | High     | Before comments feature   |
| M1-02 | Following non-host users            | Medium   | Next corrective migration |
| M1-03 | Historical report metadata          | Medium   | Clarify specification     |
| M1-04 | Parent-comment existence disclosure | Medium   | Before comments feature   |
| M1-05 | Default PUBLIC function execution   | Medium   | Before privileged RPCs    |
| M1-06 | Missing account-status fails open   | Medium   | Next corrective migration |
| M1-07 | Broad admin override semantics      | Medium   | Before privileged RPCs    |
| M1-08 | Demo account recovery risk          | High     | Before deployment         |
| M1-09 | Email local-part exposure           | Medium   | Before public signup      |
| M1-10 | Infinite event timestamps           | Medium   | Next corrective migration |
| M1-11 | Incomplete URL validation           | Low      | Event feature             |
| M1-12 | Whitespace-only text                | Low      | Next corrective migration |

The severity counts include conditional deployment risks, deferred-feature interactions and defense-in-depth findings. They should not be interpreted as 12 independently demonstrated exploitable vulnerabilities.

# **12. Final assessment**

## **Migration 1 — Qualitative assessment**

Database architecture

**9.2/10**

Privilege separation

**9.0/10**

RLS design

**8.8/10**

SECURITY DEFINER safety

**9.0/10**

Constraint completeness

**8.0/10**

Adversarial test coverage

**7.5/10**

Overall assessment

# **8.6/10**

Reviewer-assigned qualitative scores, not automated security metrics.

## **Conditions of approval**

Before proceeding with security-sensitive feature migrations:

1. Correct the default `PUBLIC` function privilege behavior.
2. Make the write-authorization helper fail closed when account-status data is missing.
3. Add direct privilege-escalation and suspension regression tests.
4. Add cross-university moderator and administrator tests.
5. Resolve comment relationship and cascading-deletion behavior before enabling comments.
6. Preserve all D-031 deployment gates and secure the deployed demo-account provisioning process.

There is no need to redesign the schema or abandon the existing architecture. The foundational approach is sound, and ordinary application development can continue locally.

If Migration 1 has already been applied to a shared environment, use a subsequent corrective migration rather than silently rewriting migration history.

**Review limitations:** This was a static review of all five attached SQL files and the three public specifications. I did not execute PostgreSQL, independently reproduce the mutation checks, inspect live database privileges, verify deployed Supabase settings or modify any project files. The findings and severity classifications are my independent engineering judgments.

## **P015 — Verdict**

# **APPROVE WITH FIXES**

Approved as a local development foundation. Not yet approved for public deployment.

Migration 1 successfully implements most of the foundational security decisions from the revised architecture. No critical direct privilege-escalation vulnerability was identified in the supplied SQL.

The remaining findings are sufficiently contained to address through targeted corrective migrations and additional regression tests. Proceed with implementation, but do not treat the reported 75/75 passing tests as complete security verification.
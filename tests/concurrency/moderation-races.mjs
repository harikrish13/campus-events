#!/usr/bin/env node
// Two-session tests for the privileged moderation RPCs (P022, ChatGPT review P021, D-051/D-052):
//   T-CON-05  approve vs reject of the same application → the second waits, then "already decided"
//   T-CON-06  remove vs restore of the same hidden event / comment → restore waits, then is refused
//             (removed is final, D-047); one audit row
//   T-CON-07  (a, M4-01) a caller with no moderator role does NOT wait on a row another session
//             has locked — immediate "not available", same as for a non-existent id
//             (b, M4-03) a moderator suspended while waiting for the lock is refused after it
//
// Safety guards and psql helpers: ./local-db.mjs (local Docker DB container only, no
// credentials; refuses otherwise). Fixtures are committed, unique per run, and deleted.
//
// Run: npm run test:concurrency   (needs `npx supabase start`)
import { randomUUID } from "node:crypto";
import { asUser, checker, insertUsers, lockWaiters, psql, scalar, sleep } from "./local-db.mjs";

const HOLD_SECONDS = 3;
const LOCK_TIMEOUT_MS = 1500; // a caller that (wrongly) waits on the lock fails with "lock timeout" instead

const run = randomUUID().slice(0, 8);
const u = {
  applicant1: randomUUID(),
  applicant2: randomUUID(),
  applicant3: randomUUID(),
  modA: randomUUID(),
  modB: randomUUID(),
  modC: randomUUID(),
  student: randomUUID(),
  host: randomUUID(),
};
const app1 = randomUUID(); // T-CON-05
const app2 = randomUUID(); // T-CON-07a
const app3 = randomUUID(); // T-CON-07b
const evRace = randomUUID(); // T-CON-06 event (hidden)
const evLock = randomUUID(); // T-CON-07a event (visible); also holds the T-CON-06 comment
const cmRace = randomUUID(); // T-CON-06 comment (hidden)
const userIds = Object.values(u).map((x) => `'${x}'`).join(", ");
const targetIds = [app1, app2, app3, evRace, evLock, cmRace].map((x) => `'${x}'`).join(", ");
const { check, summary } = checker();

async function cleanup() {
  await psql(`
    delete from public.audit_log where target_id in (${targetIds});
    delete from public.comments where id = '${cmRace}' or event_id in ('${evRace}', '${evLock}');
    delete from public.events where id in ('${evRace}', '${evLock}');
    delete from public.user_roles where user_id in (${userIds});
    delete from public.host_applications where user_id in (${userIds});
    delete from auth.users where id in (${userIds});`);
}

/** Session A runs `sqlA` inside a transaction it holds for HOLD_SECONDS; B runs `sqlB` meanwhile. */
async function race(userA, sqlA, userB, sqlB, waitFragment) {
  const sessionA = psql(`begin; ${userA ? asUser(userA) : ""} ${sqlA}; select pg_sleep(${HOLD_SECONDS}); commit;`);
  await sleep(1000); // A holds the row lock and sleeps inside its transaction
  const sessionB = psql(`begin; ${asUser(userB)} set local lock_timeout = '${(HOLD_SECONDS + 5) * 1000}ms'; ${sqlB}; commit;`);
  await sleep(700);
  const waiting = waitFragment ? await lockWaiters(waitFragment) : null;
  const [a, b] = await Promise.all([sessionA, sessionB]);
  return { a, b, waiting };
}

try {
  const fx = await psql(`
    ${insertUsers(Object.entries(u).map(([name, id]) => [id, `race-${run}-${name.toLowerCase()}@charlotte.edu`]))}
    insert into public.user_roles (user_id, role, university_id)
    select x.id, x.role::public.app_role, (select id from public.universities where slug = 'unc-charlotte')
    from (values ('${u.modA}'::uuid, 'moderator'), ('${u.modB}'::uuid, 'moderator'),
                 ('${u.modC}'::uuid, 'moderator'), ('${u.host}'::uuid, 'host')) as x(id, role);
    insert into public.host_applications (id, user_id, org_name, org_role, description, proof_url) values
      ('${app1}', '${u.applicant1}', 'Race Club 1', 'Lead', 'Concurrency test', 'https://club.example/race-1'),
      ('${app2}', '${u.applicant2}', 'Race Club 2', 'Lead', 'Concurrency test', 'https://club.example/race-2'),
      ('${app3}', '${u.applicant3}', 'Race Club 3', 'Lead', 'Concurrency test', 'https://club.example/race-3');
    insert into public.events (id, host_id, university_id, title, category_id, starts_at, ends_at, event_type, lat, lng, visibility, moderation)
    select x.id, '${u.host}', un.id, x.title, (select id from public.categories where name = 'Tech'),
           now() + interval '1 day', now() + interval '1 day 1 hour', 'in_person', un.center_lat, un.center_lng, 'open',
           x.state::public.moderation_state
    from (values ('${evRace}'::uuid, 'Race event (hidden)', 'hidden'), ('${evLock}'::uuid, 'Lock event', 'visible')) as x(id, title, state)
    cross join public.universities un where un.slug = 'unc-charlotte';
    insert into public.comments (id, event_id, author_id, body, moderation)
    values ('${cmRace}', '${evLock}', '${u.student}', 'Race comment', 'hidden');`);
  if (fx.code !== 0) throw new Error(`fixtures failed: ${fx.stderr}`);

  // -------------------------------------------------------------------------
  // T-CON-05: A approves (holds), B rejects meanwhile
  // -------------------------------------------------------------------------
  {
    const { a, b, waiting } = await race(
      u.modA, `select public.approve_host_application('${app1}')`,
      u.modB, `select public.reject_host_application('${app1}', 'Race reject')`,
      "reject_host_application",
    );
    check(waiting >= 1, `T-CON-05: B (reject) is blocked on A's lock (waiting sessions: ${waiting})`);
    check(a.code === 0, `T-CON-05: A approved and committed${a.code ? ` — ${a.stderr}` : ""}`);
    check(b.code !== 0 && /Application already decided/.test(b.stderr), `T-CON-05: B's reject failed with "Application already decided" (got: ${b.stderr || "success"})`);
    const s = await scalar(`
      select (select status::text || ':' || (decided_by = '${u.modA}') || ':' || (decision_reason is null) from public.host_applications where id = '${app1}')
         || '|' || (select count(*) from public.user_roles where user_id = '${u.applicant1}' and role = 'host')
         || '|' || (select count(*) from public.audit_log where target_id = '${app1}');`);
    check(s === "approved:true:true|1|1", `T-CON-05: approved by A, no reject reason, 1 host role, 1 audit row (${s})`);
  }

  // -------------------------------------------------------------------------
  // T-CON-06: A removes hidden content (holds), B restores it meanwhile — event, then comment
  // -------------------------------------------------------------------------
  for (const [target, id, table] of [["event", evRace, "events"], ["comment", cmRace, "comments"]]) {
    const { a, b, waiting } = await race(
      u.modA, `select public.moderate_content('${target}', '${id}', 'remove', 'Race remove')`,
      u.modB, `select public.moderate_content('${target}', '${id}', 'restore', 'Race restore')`,
      "Race restore",
    );
    check(waiting >= 1, `T-CON-06 (${target}): B (restore) is blocked on A's lock (waiting sessions: ${waiting})`);
    check(a.code === 0, `T-CON-06 (${target}): A removed and committed${a.code ? ` — ${a.stderr}` : ""}`);
    check(b.code !== 0 && /not allowed for the content's current state/.test(b.stderr), `T-CON-06 (${target}): B's restore refused after A's commit (got: ${b.stderr || "success"})`);
    const s = await scalar(`
      select (select moderation::text from public.${table} where id = '${id}')
         || '|' || (select count(*) from public.audit_log where target_id = '${id}')
         || '|' || (select count(*) from public.audit_log where target_id = '${id}' and actor_id = '${u.modA}' and action = 'moderate_content:remove');`);
    check(s === "removed|1|1", `T-CON-06 (${target}): final state removed, exactly one audit row (A's remove) (${s})`);
  }

  // -------------------------------------------------------------------------
  // T-CON-07a (M4-01): an unauthorized caller doesn't wait on a locked row
  // -------------------------------------------------------------------------
  {
    const holder = psql(`begin;
      select 1 from public.host_applications where id = '${app2}' for update;
      select 1 from public.events where id = '${evLock}' for update;
      select pg_sleep(${HOLD_SECONDS}); commit;`);
    await sleep(1000);
    const callAs = (sql) => psql(`begin; ${asUser(u.student)} set local lock_timeout = '${LOCK_TIMEOUT_MS}ms'; ${sql}; commit;`);
    const [appCall, evCall, missingCall] = await Promise.all([
      callAs(`select public.approve_host_application('${app2}')`),
      callAs(`select public.moderate_content('event', '${evLock}', 'hide', 'x')`),
      callAs(`select public.approve_host_application('${randomUUID()}')`),
    ]);
    await holder;
    check(/Application not available/.test(appCall.stderr) && !/lock timeout/.test(appCall.stderr),
      `T-CON-07a: student approving a LOCKED application gets "Application not available" at once (${appCall.ms} ms; got: ${appCall.stderr || "success"})`);
    check(/Content not available/.test(evCall.stderr) && !/lock timeout/.test(evCall.stderr),
      `T-CON-07a: student moderating a LOCKED event gets "Content not available" at once (${evCall.ms} ms; got: ${evCall.stderr || "success"})`);
    check(/Application not available/.test(missingCall.stderr),
      `T-CON-07a (control): a non-existent application gives the same error (${missingCall.ms} ms)`);
    check(appCall.ms < LOCK_TIMEOUT_MS && evCall.ms < LOCK_TIMEOUT_MS,
      `T-CON-07a: neither call waited for the lock (${appCall.ms} ms, ${evCall.ms} ms < ${LOCK_TIMEOUT_MS} ms)`);
  }

  // -------------------------------------------------------------------------
  // T-CON-07b (M4-03): a moderator suspended while waiting for the lock is refused after it
  // -------------------------------------------------------------------------
  {
    const holder = psql(`begin; select 1 from public.host_applications where id = '${app3}' for update;
      select pg_sleep(${HOLD_SECONDS}); commit;`);
    await sleep(1000);
    const modCall = psql(`begin; ${asUser(u.modC)} select public.approve_host_application('${app3}'); commit;`);
    await sleep(700);
    const waiting = await lockWaiters("approve_host_application");
    check(waiting >= 1, `T-CON-07b: moderator C is waiting for the lock (waiting sessions: ${waiting})`);
    await scalar(`update public.account_status set suspended_at = now(), reason = 'race test' where user_id = '${u.modC}'; select 1;`);
    const [c] = await Promise.all([modCall, holder]);
    check(c.code !== 0 && /Application not available/.test(c.stderr),
      `T-CON-07b: C, suspended while waiting, is refused after getting the lock (got: ${c.stderr || "success"})`);
    const s = await scalar(`
      select (select status::text from public.host_applications where id = '${app3}')
         || '|' || (select count(*) from public.user_roles where user_id = '${u.applicant3}' and role = 'host')
         || '|' || (select count(*) from public.audit_log where target_id = '${app3}');`);
    check(s === "pending|0|0", `T-CON-07b: application still pending, no role, no audit row (${s})`);
  }
} catch (err) {
  check(false, `unexpected error: ${err.message}`);
} finally {
  await cleanup();
  const left = await scalar(`select count(*) from auth.users where id in (${userIds});`).catch(() => "?");
  console.log(`cleanup: ${left === "0" ? "fixtures removed" : `WARNING ${left} fixture users left`}`);
}

process.exit(summary("T-CON-05/06/07") ? 0 : 1);

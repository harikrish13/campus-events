#!/usr/bin/env node
// T-CON-04 (P020): two moderators approve the same host application at the same time.
// Expected: the row lock (SELECT ... FOR UPDATE in approve_host_application) makes the
// second call WAIT for the first to commit, then fail with "Application already decided";
// exactly one host role and one audit row exist.
//
// Safety guards and psql helpers: ./local-db.mjs (local Docker DB container only, no
// credentials; refuses otherwise). Fixtures are committed, unique per run, and deleted.
//
// Run: npm run test:concurrency   (needs `npx supabase start`)
import { randomUUID } from "node:crypto";
import { asUser, checker, insertUsers, lockWaiters, psql, scalar, sleep } from "./local-db.mjs";

const HOLD_SECONDS = 3;

// ---------------------------------------------------------------------------
// Fixtures (committed; unique per run)
// ---------------------------------------------------------------------------
const run = randomUUID().slice(0, 8);
const applicant = randomUUID();
const modA = randomUUID();
const modB = randomUUID();
const app = randomUUID();
const ids = [applicant, modA, modB].map((u) => `'${u}'`).join(", ");
const { check, summary } = checker();

async function cleanup() {
  await psql(`
    delete from public.user_roles where user_id in (${ids});
    delete from public.host_applications where id = '${app}' or user_id in (${ids});
    delete from public.audit_log where target_id = '${app}';
    delete from auth.users where id in (${ids});`);
}

try {
  const fx = await psql(`
    ${insertUsers([
      [applicant, `race-${run}-applicant@charlotte.edu`],
      [modA, `race-${run}-mod-a@charlotte.edu`],
      [modB, `race-${run}-mod-b@charlotte.edu`],
    ])}
    insert into public.user_roles (user_id, role, university_id)
    select u, 'moderator', (select id from public.universities where slug = 'unc-charlotte') from unnest(array['${modA}'::uuid, '${modB}'::uuid]) u;
    insert into public.host_applications (id, user_id, org_name, org_role, description, proof_url)
    values ('${app}', '${applicant}', 'Race Club', 'Lead', 'Concurrency test', 'https://club.example/race');`);
  if (fx.code !== 0) throw new Error(`fixtures failed: ${fx.stderr}`);

  // -------------------------------------------------------------------------
  // The race: A approves and holds its transaction; B approves meanwhile
  // -------------------------------------------------------------------------
  const sessionA = psql(`begin; ${asUser(modA)}
    select public.approve_host_application('${app}');
    select pg_sleep(${HOLD_SECONDS});
    commit;`);
  await sleep(1000); // A has taken the row lock and is sleeping inside its transaction

  const sessionB = psql(`begin; ${asUser(modB)}
    select public.approve_host_application('${app}');
    commit;`);
  await sleep(700);
  const waiting = await lockWaiters("approve_host_application");
  check(waiting >= 1, `session B is blocked on a lock while A holds the application row (waiting sessions: ${waiting})`);

  const [a, b] = await Promise.all([sessionA, sessionB]);
  check(a.code === 0, `session A (moderator A) approved and committed${a.code ? ` — ${a.stderr}` : ""}`);
  check(b.code !== 0 && /Application already decided/.test(b.stderr), `session B failed with "Application already decided" (got: ${b.stderr || "success"})`);
  check(b.ms >= 1500, `session B waited for A's commit (${b.ms} ms) instead of reading a stale "pending"`);

  const state = await scalar(`
    select (select status::text || ':' || (decided_by = '${modA}') from public.host_applications where id = '${app}')
       || '|' || (select count(*) from public.user_roles where user_id = '${applicant}' and role = 'host')
       || '|' || (select count(*) from public.audit_log where target_id = '${app}')
       || '|' || (select count(*) from public.audit_log where target_id = '${app}' and actor_id = '${modA}');`);
  const [status, roles, audits, auditsByA] = state.split("|");
  check(status === "approved:true", `application approved by moderator A only (${status})`);
  check(roles === "1", `exactly one host role granted (${roles})`);
  check(audits === "1" && auditsByA === "1", `exactly one audit row, written by moderator A (${audits})`);
} catch (err) {
  check(false, `unexpected error: ${err.message}`);
} finally {
  await cleanup();
  const left = await scalar(`select count(*) from auth.users where id in (${ids});`).catch(() => "?");
  console.log(`cleanup: ${left === "0" ? "fixtures removed" : `WARNING ${left} fixture users left`}`);
}

process.exit(summary("T-CON-04") ? 0 : 1);

#!/usr/bin/env node
// T-MOD-04 (P024, FR-25, US-17 AC1): a host at 4 of 5 events today sends two event inserts
// at the same moment → exactly one is saved, the other gets the daily-limit error (CP004).
// The atomic upsert in private.consume_quota (INSERT … ON CONFLICT DO UPDATE … WHERE
// count < limit) makes the second insert wait for the first and then see count = 5.
//
// Safety guards and psql helpers: ./local-db.mjs (local Docker DB container only, no
// credentials; refuses otherwise). Fixtures are committed, unique per run, and deleted.
//
// Run: npm run test:concurrency   (needs `npx supabase start`)
import { randomUUID } from "node:crypto";
import { asUser, checker, insertUsers, lockWaiters, psql, scalar, sleep } from "./local-db.mjs";

const HOLD_SECONDS = 3;
const run = randomUUID().slice(0, 8);
const host = randomUUID();
const { check, summary } = checker();

const insertEvent = (tag) => `
  insert into public.events (title, category_id, starts_at, ends_at, event_type, meeting_url, visibility)
  values ('Quota race ${run} ${tag}', (select id from public.categories where name = 'Tech'),
          now() + interval '1 day', now() + interval '1 day 1 hour', 'online', 'https://meet.example/${run}-${tag}', 'open')`;

async function cleanup() {
  await psql(`
    delete from public.events where host_id = '${host}';
    delete from public.quota_usage where scope = '${host}';
    delete from public.user_roles where user_id = '${host}';
    delete from auth.users where id = '${host}';`);
}

try {
  const fx = await psql(`
    ${insertUsers([[host, `race-${run}-host@charlotte.edu`]])}
    insert into public.user_roles (user_id, role, university_id)
    values ('${host}', 'host', (select id from public.universities where slug = 'unc-charlotte'));
    -- 4 events already today (university-local day), so the next one is the 5th and last.
    insert into public.quota_usage (scope, action, day, count)
    values ('${host}', 'event', (now() at time zone 'America/New_York')::date, 4);`);
  if (fx.code !== 0) throw new Error(`fixtures failed: ${fx.stderr}`);

  const sessionA = psql(`begin; ${asUser(host)} ${insertEvent("A")}; select pg_sleep(${HOLD_SECONDS}); commit;`);
  await sleep(1000);
  const sessionB = psql(`begin; ${asUser(host)} ${insertEvent("B")}; commit;`);
  await sleep(700);
  const waiting = await lockWaiters(`Quota race ${run} B`);
  check(waiting >= 1, `T-MOD-04: insert B waits on A's quota row while A's transaction is open (waiting sessions: ${waiting})`);

  const [a, b] = await Promise.all([sessionA, sessionB]);
  check(a.code === 0, `T-MOD-04: insert A (the 5th event) committed${a.code ? ` — ${a.stderr}` : ""}`);
  check(b.code !== 0 && /Daily limit reached/.test(b.stderr), `T-MOD-04: insert B (would be the 6th) rejected with the daily limit (got: ${b.stderr || "success"})`);

  const s = await scalar(`
    select (select count(*) from public.events where host_id = '${host}')
       || '|' || (select count from public.quota_usage where scope = '${host}' and action = 'event'
                  and day = (now() at time zone 'America/New_York')::date);`);
  check(s === "1|5", `T-MOD-04: exactly one event saved and the counter is 5, not 6 (${s})`);
} catch (err) {
  check(false, `unexpected error: ${err.message}`);
} finally {
  await cleanup();
  const left = await scalar(`select count(*) from auth.users where id = '${host}';`).catch(() => "?");
  console.log(`cleanup: ${left === "0" ? "fixtures removed" : `WARNING ${left} fixture users left`}`);
}

process.exit(summary("T-MOD-04") ? 0 : 1);

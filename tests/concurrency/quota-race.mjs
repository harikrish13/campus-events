#!/usr/bin/env node
// T-MOD-04 (P024, FR-25, US-17 AC1): a host at 4 of 5 events today sends two event inserts
// at the same moment → exactly one is saved, the other gets the daily-limit error (CP004).
// The atomic upsert in private.consume_quota (INSERT … ON CONFLICT DO UPDATE … WHERE
// count < limit) makes the second insert wait for the first and then see count = 5.
//
// Comments part (P026, US-05 "Limits under concurrency"): a student with 29 comments today
// sends two comments at the same moment → exactly one is saved and the counter is 30. The
// second waits on the first one's quota/burst rows and is then refused (with both a 30/day
// cap and a 10 s burst, the burst answers first for one user's simultaneous comments).
//
// Safety guards and psql helpers: ./local-db.mjs (local Docker DB container only, no
// credentials; refuses otherwise). Fixtures are committed, unique per run, and deleted.
//
// Run: npm run test:concurrency   (needs `npx supabase start`)
import { randomUUID } from "node:crypto";
import { asUser, checker, insertUsers, psql, scalar, sleep, waitForLockWaiter } from "./local-db.mjs";

const HOLD_SECONDS = 3;
const run = randomUUID().slice(0, 8);
const host = randomUUID();
const commenter = randomUUID();
const eventId = randomUUID();
const { check, summary } = checker();

const insertEvent = (tag) => `
  insert into public.events (title, category_id, starts_at, ends_at, event_type, meeting_url, visibility)
  values ('Quota race ${run} ${tag}', (select id from public.categories where name = 'Tech'),
          now() + interval '1 day', now() + interval '1 day 1 hour', 'online', 'https://meet.example/${run}-${tag}', 'open')`;

async function cleanup() {
  await psql(`
    delete from public.comments where author_id = '${commenter}';
    delete from public.events where host_id = '${host}';
    delete from public.quota_usage where scope in ('${host}', '${commenter}');
    delete from public.burst_usage where user_id = '${commenter}';
    delete from public.user_roles where user_id = '${host}';
    delete from auth.users where id in ('${host}', '${commenter}');`);
}

try {
  const fx = await psql(`
    ${insertUsers([[host, `race-${run}-host@charlotte.edu`], [commenter, `race-${run}-commenter@charlotte.edu`]])}
    insert into public.user_roles (user_id, role, university_id)
    values ('${host}', 'host', (select id from public.universities where slug = 'unc-charlotte'));
    -- 4 events already today (university-local day), so the next one is the 5th and last.
    insert into public.quota_usage (scope, action, day, count)
    values ('${host}', 'event', (now() at time zone 'America/New_York')::date, 4);`);
  if (fx.code !== 0) throw new Error(`fixtures failed: ${fx.stderr}`);

  const sessionA = psql(`begin; ${asUser(host)} ${insertEvent("A")}; select pg_sleep(${HOLD_SECONDS}); commit;`);
  await sleep(1000);
  const sessionB = psql(`begin; ${asUser(host)} ${insertEvent("B")}; commit;`);
  const waiting = await waitForLockWaiter(`Quota race ${run} B`);
  check(waiting >= 1, `T-MOD-04: insert B waits on A's quota row while A's transaction is open (waiting sessions: ${waiting})`);

  const [a, b] = await Promise.all([sessionA, sessionB]);
  check(a.code === 0, `T-MOD-04: insert A (the 5th event) committed${a.code ? ` — ${a.stderr}` : ""}`);
  check(b.code !== 0 && /Daily limit reached/.test(b.stderr), `T-MOD-04: insert B (would be the 6th) rejected with the daily limit (got: ${b.stderr || "success"})`);

  const s = await scalar(`
    select (select count(*) from public.events where host_id = '${host}')
       || '|' || (select count from public.quota_usage where scope = '${host}' and action = 'event'
                  and day = (now() at time zone 'America/New_York')::date);`);
  check(s === "1|5", `T-MOD-04: exactly one event saved and the counter is 5, not 6 (${s})`);

  // ---------------------------------------------------------------------------
  // Comments: 29 today, two at the same moment → exactly one saved (US-05)
  // ---------------------------------------------------------------------------
  const cfx = await psql(`
    select set_config('request.jwt.claims', '', false);
    insert into public.events (id, host_id, university_id, title, category_id, starts_at, ends_at, event_type, meeting_url, visibility)
    values ('${eventId}', '${host}', (select id from public.universities where slug = 'unc-charlotte'), 'Comment race ${run}',
            (select id from public.categories where name = 'Tech'), now() + interval '1 day', now() + interval '1 day 1 hour',
            'online', 'https://meet.example/${run}-c', 'open');
    insert into public.quota_usage (scope, action, day, count)
    values ('${commenter}', 'comment', (now() at time zone 'America/New_York')::date, 29);`);
  if (cfx.code !== 0) throw new Error(`comment fixtures failed: ${cfx.stderr}`);
  const insertComment = (tag) => `insert into public.comments (event_id, body) values ('${eventId}', 'Comment race ${run} ${tag}')`;
  const cA = psql(`begin; ${asUser(commenter)} ${insertComment("A")}; select pg_sleep(${HOLD_SECONDS}); commit;`);
  await sleep(1000);
  const cB = psql(`begin; ${asUser(commenter)} ${insertComment("B")}; commit;`);
  const cWaiting = await waitForLockWaiter(`Comment race ${run} B`);
  check(cWaiting >= 1, `T-MOD-04 (comments): comment B waits on A's quota/burst row (waiting sessions: ${cWaiting})`);
  const [ra, rb] = await Promise.all([cA, cB]);
  check(ra.code === 0, `T-MOD-04 (comments): comment A (the 30th) committed${ra.code ? ` — ${ra.stderr}` : ""}`);
  check(rb.code !== 0 && /Posting too fast|Daily limit reached/.test(rb.stderr),
    `T-MOD-04 (comments): comment B refused by a limit (got: ${rb.stderr.split(String.fromCharCode(10))[0] || "success"})`);
  const cs = await scalar(`
    select (select count(*) from public.comments where author_id = '${commenter}')
       || '|' || (select count from public.quota_usage where scope = '${commenter}' and action = 'comment'
                  and day = (now() at time zone 'America/New_York')::date);`);
  check(cs === "1|30", `T-MOD-04 (comments): exactly one comment saved and the counter is 30, not 31 (${cs})`);
} catch (err) {
  check(false, `unexpected error: ${err.message}`);
} finally {
  await cleanup();
  const left = await scalar(`select count(*) from auth.users where id = '${host}';`).catch(() => "?");
  console.log(`cleanup: ${left === "0" ? "fixtures removed" : `WARNING ${left} fixture users left`}`);
}

process.exit(summary("T-MOD-04") ? 0 : 1);

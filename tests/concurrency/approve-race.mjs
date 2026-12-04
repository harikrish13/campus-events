#!/usr/bin/env node
// T-CON-04 (P020): two moderators approve the same host application at the same time.
// Expected: the row lock (SELECT ... FOR UPDATE in approve_host_application) makes the
// second call WAIT for the first to commit, then fail with "Application already decided";
// exactly one host role and one audit row exist.
//
// pgTAP runs in a single session, so this uses two real psql sessions inside the LOCAL
// Supabase DB container (`docker exec ... psql`, local socket, no password).
//
// SAFETY (Hari, P020): refuses to run unless the target is this project's local Docker
// DB container; never reads .env files or any credentials. Fixtures are committed (a
// second session must see them), uniquely named per run, and deleted at the end.
//
// Run: npm run test:concurrency   (needs `npx supabase start`)
import { spawn, spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import path from "node:path";

const PROJECT = "campus-events";
const CONTAINER = `supabase_db_${PROJECT}`;
const IMAGE_PREFIX = "public.ecr.aws/supabase/postgres:";
const HOLD_SECONDS = 3;

function fail(msg) {
  console.error(`REFUSED/FAILED: ${msg}`);
  process.exit(1);
}

// ---------------------------------------------------------------------------
// 1. Guards: local Docker engine + this project's local DB container only
// ---------------------------------------------------------------------------
if (process.env.DOCKER_HOST) fail("DOCKER_HOST is set — this script only targets the local Docker engine.");
if (process.env.DOCKER_CONTEXT) fail("DOCKER_CONTEXT is set — this script only targets the default local engine.");

const ctx = spawnSync("docker", ["context", "inspect", "--format", "{{.Endpoints.docker.Host}}"], { encoding: "utf8" });
if (ctx.status !== 0) fail("cannot inspect the Docker context (is Docker running?).");
const endpoint = ctx.stdout.trim();
if (!/^(npipe|unix):\/\//.test(endpoint)) fail(`Docker endpoint "${endpoint}" is not a local socket/pipe.`);

const insp = spawnSync(
  "docker",
  ["inspect", CONTAINER, "--format", "{{json .Config.Labels}}|{{.Config.Image}}|{{.State.Running}}"],
  { encoding: "utf8" },
);
if (insp.status !== 0) fail(`container ${CONTAINER} not found — start the local stack with \`npx supabase start\`.`);
const [labelsJson, image, running] = insp.stdout.trim().split("|");
const labels = JSON.parse(labelsJson);
const sameDir = (a, b) => path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase();
if (labels["com.supabase.cli.project"] !== PROJECT) fail("container is not this project's Supabase CLI database.");
if (!labels["com.supabase.cli.workdir"] || !sameDir(labels["com.supabase.cli.workdir"], process.cwd()))
  fail("container belongs to a different working directory; run from the repo root.");
if (!image.startsWith(IMAGE_PREFIX)) fail(`unexpected image ${image}.`);
if (running !== "true") fail(`${CONTAINER} is not running.`);

// ---------------------------------------------------------------------------
// 2. psql helpers (docker exec, local socket; no credentials anywhere)
// ---------------------------------------------------------------------------
function psql(sql) {
  return new Promise((resolve) => {
    const started = Date.now();
    const p = spawn("docker", ["exec", "-i", CONTAINER, "psql", "-U", "postgres", "-d", "postgres", "-At", "-v", "ON_ERROR_STOP=1"]);
    let stdout = "";
    let stderr = "";
    p.stdout.on("data", (d) => (stdout += d));
    p.stderr.on("data", (d) => (stderr += d));
    p.on("close", (code) => resolve({ code, stdout: stdout.trim(), stderr: stderr.trim(), ms: Date.now() - started }));
    p.stdin.end(sql);
  });
}
async function scalar(sql) {
  const r = await psql(sql);
  if (r.code !== 0) throw new Error(r.stderr);
  return r.stdout;
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const asUser = (uid) =>
  `select set_config('request.jwt.claims', '{"sub":"${uid}","role":"authenticated"}', true); set local role authenticated;`;

// ---------------------------------------------------------------------------
// 3. Fixtures (committed; unique per run)
// ---------------------------------------------------------------------------
const run = randomUUID().slice(0, 8);
const applicant = randomUUID();
const modA = randomUUID();
const modB = randomUUID();
const app = randomUUID();
const ids = [applicant, modA, modB].map((u) => `'${u}'`).join(", ");

const results = [];
const check = (ok, label) => {
  results.push(ok);
  console.log(`${ok ? "PASS" : "FAIL"}  ${label}`);
};

async function cleanup() {
  await psql(`
    delete from public.user_roles where user_id in (${ids});
    delete from public.host_applications where id = '${app}' or user_id in (${ids});
    delete from public.audit_log where target_id = '${app}';
    delete from auth.users where id in (${ids});`);
}

try {
  const fx = await psql(`
    insert into auth.users (instance_id, id, aud, role, email, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
    select '00000000-0000-0000-0000-000000000000', x.id, 'authenticated', 'authenticated', x.email, now(),
           '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now()
    from (values ('${applicant}'::uuid, 'race-${run}-applicant@charlotte.edu'),
                 ('${modA}'::uuid,      'race-${run}-mod-a@charlotte.edu'),
                 ('${modB}'::uuid,      'race-${run}-mod-b@charlotte.edu')) as x(id, email);
    insert into public.user_roles (user_id, role, university_id)
    select u, 'moderator', (select id from public.universities where slug = 'unc-charlotte') from unnest(array['${modA}'::uuid, '${modB}'::uuid]) u;
    insert into public.host_applications (id, user_id, org_name, org_role, description, proof_url)
    values ('${app}', '${applicant}', 'Race Club', 'Lead', 'Concurrency test', 'https://club.example/race');`);
  if (fx.code !== 0) throw new Error(`fixtures failed: ${fx.stderr}`);

  // -------------------------------------------------------------------------
  // 4. The race: A approves and holds its transaction; B approves meanwhile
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
  const waiting = await scalar(
    `select count(*) from pg_stat_activity where wait_event_type = 'Lock' and query like '%approve_host_application%';`,
  );
  check(Number(waiting) >= 1, `session B is blocked on a lock while A holds the application row (waiting sessions: ${waiting})`);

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

const passed = results.filter(Boolean).length;
console.log(`\nT-CON-04: ${passed}/${results.length} checks passed`);
process.exit(passed === results.length && results.length > 0 ? 0 : 1);

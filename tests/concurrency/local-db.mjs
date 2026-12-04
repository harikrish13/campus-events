// Shared by the two-session concurrency tests (T-CON-04 … T-CON-07).
// pgTAP runs in a single session, so these tests use real psql sessions inside the LOCAL
// Supabase DB container (`docker exec ... psql`, local socket, no password).
//
// SAFETY (Hari, P020, D-049): importing this module REFUSES to continue unless the target
// is this project's local Docker DB container; nothing here reads .env files or any
// credentials. Each test commits uniquely named fixtures (a second session must see them)
// and deletes them at the end.
import { spawn, spawnSync } from "node:child_process";
import path from "node:path";

const PROJECT = "campus-events";
export const CONTAINER = `supabase_db_${PROJECT}`;
const IMAGE_PREFIX = "public.ecr.aws/supabase/postgres:";

export function fail(msg) {
  console.error(`REFUSED/FAILED: ${msg}`);
  process.exit(1);
}

// ---------------------------------------------------------------------------
// Guards: local Docker engine + this project's local DB container only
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
// psql helpers (docker exec, local socket; no credentials anywhere)
// ---------------------------------------------------------------------------
export function psql(sql) {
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

export async function scalar(sql) {
  const r = await psql(sql);
  if (r.code !== 0) throw new Error(r.stderr);
  return r.stdout;
}

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** SQL that makes the rest of the current transaction act as `uid` (like an API call with that user's JWT). */
export const asUser = (uid) =>
  `select set_config('request.jwt.claims', '{"sub":"${uid}","role":"authenticated"}', true); set local role authenticated;`;

/** SQL inserting confirmed auth users (the signup trigger creates their profiles). */
export const insertUsers = (users) => `
  insert into auth.users (instance_id, id, aud, role, email, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  select '00000000-0000-0000-0000-000000000000', x.id, 'authenticated', 'authenticated', x.email, now(),
         '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now()
  from (values ${users.map(([id, email]) => `('${id}'::uuid, '${email}')`).join(", ")}) as x(id, email);`;

/** Number of sessions currently waiting on a lock whose query mentions `fragment`. */
export async function lockWaiters(fragment) {
  return Number(
    await scalar(`select count(*) from pg_stat_activity where wait_event_type = 'Lock' and query like '%${fragment}%';`),
  );
}

/**
 * Polls until a session whose query mentions `fragment` is waiting on a lock, for up to
 * `timeoutMs` (default ~2 s; the lock holder sleeps 3 s). Same assertion as one sample —
 * "B was seen waiting while A held the lock" — without depending on how fast B's
 * `docker exec` starts under load (D-058 follow-up, Hari: P025 prompt; a single sample at
 * 700 ms missed once in P024).
 */
export async function waitForLockWaiter(fragment, timeoutMs = 2000) {
  const deadline = Date.now() + timeoutMs;
  let n = 0;
  do {
    n = await lockWaiters(fragment);
    if (n >= 1) return n;
    await sleep(100);
  } while (Date.now() < deadline);
  return n;
}

export function checker() {
  const results = [];
  const check = (ok, label) => {
    results.push(ok);
    console.log(`${ok ? "PASS" : "FAIL"}  ${label}`);
  };
  const summary = (name) => {
    const passed = results.filter(Boolean).length;
    console.log(`\n${name}: ${passed}/${results.length} checks passed`);
    return passed === results.length && results.length > 0;
  };
  return { check, summary };
}

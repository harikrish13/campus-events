import { NextResponse } from "next/server";
import { checkFlyer, FLYER_MAX_BYTES } from "@/features/events/flyer";
import { EXTRACT_STATUS, type ExtractError } from "@/features/flyer-ai/messages";
import { geminiFlyerProvider, ProviderNotConfiguredError } from "@/lib/ai/gemini";
import { createClient } from "@/lib/supabase/server";
import { flyerExtractionSchema, type FlyerExtraction } from "@/schemas/flyer-extraction";

// POST /api/flyer/extract — AI flyer autofill (FR-32–35, FR-39; architecture §4.7).
//  1. session (the user's own; RLS and the RPC's checks apply)
//  2. file checks: ≤ 4 MB (D-074) + JPG/PNG/WebP by signature — before the quota (D-069)
//  3. RPC consume_extract_quota(): host + can_write + 20/host/day + 200/day (migration 9)
//  4. provider: fixed prompt + image only, 15 s AbortController budget
//  5. Zod-validate the untrusted answer; any violation → manual entry
// Nothing is stored. The only log line is {event, outcome, latencyMs}.

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const EXTRACT_TIMEOUT_MS = 15_000;

const NO_STORE = { "Cache-Control": "no-store, private" };

function fail(code: ExtractError, startedAt: number) {
  log(code, startedAt);
  return NextResponse.json({ error: code }, { status: EXTRACT_STATUS[code], headers: NO_STORE });
}

function log(outcome: "ok" | ExtractError, startedAt: number) {
  console.info(JSON.stringify({ event: "flyer_extract", outcome, latencyMs: Math.round(performance.now() - startedAt) }));
}

export async function POST(request: Request) {
  const startedAt = performance.now();

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return fail("signed_out", startedAt);

  // Refuse obviously oversized bodies before reading them (multipart adds a little overhead).
  const declared = Number(request.headers.get("content-length") ?? 0);
  if (declared > FLYER_MAX_BYTES + 64 * 1024) return fail("too_large", startedAt);

  let file: FormDataEntryValue | null;
  try {
    file = (await request.formData()).get("flyer");
  } catch {
    return fail("invalid_file", startedAt);
  }
  if (!(file instanceof File)) return fail("invalid_file", startedAt);
  if (file.size > FLYER_MAX_BYTES) return fail("too_large", startedAt);
  const bytes = new Uint8Array(await file.arrayBuffer());
  const check = checkFlyer(bytes.byteLength, bytes);
  if (!check.ok) return fail(bytes.byteLength > FLYER_MAX_BYTES ? "too_large" : "invalid_file", startedAt);

  const { error: quotaError } = await supabase.rpc("consume_extract_quota");
  if (quotaError) {
    if (quotaError.code === "42501") return fail("not_allowed", startedAt);
    if (quotaError.code === "CP004") return fail("limit", startedAt);
    return fail("failed", startedAt);
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), EXTRACT_TIMEOUT_MS);
  let raw: string;
  try {
    raw = await geminiFlyerProvider.extract(
      { mimeType: check.type.contentType, base64: Buffer.from(bytes).toString("base64") },
      controller.signal,
    );
  } catch (e) {
    if (controller.signal.aborted) return fail("timeout", startedAt);
    if (e instanceof ProviderNotConfiguredError) return fail("failed", startedAt);
    return fail("unreadable", startedAt);
  } finally {
    clearTimeout(timer);
  }

  let fields: FlyerExtraction;
  try {
    const parsed = flyerExtractionSchema.safeParse(JSON.parse(raw));
    if (!parsed.success) return fail("unreadable", startedAt);
    fields = parsed.data;
  } catch {
    return fail("unreadable", startedAt);
  }

  log("ok", startedAt);
  return NextResponse.json({ fields }, { headers: NO_STORE });
}

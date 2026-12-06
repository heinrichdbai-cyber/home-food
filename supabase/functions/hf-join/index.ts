// Home Food: join with the invite code. Creates (or reuses) the account and adds it to the household (max 8).
import { createClient } from "npm:@supabase/supabase-js@2.49.1";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (b: unknown, status = 200) =>
  new Response(JSON.stringify(b), { status, headers: { ...cors, "Content-Type": "application/json" } });

async function sha256(s: string) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "POST only" }, 405);
  const url = Deno.env.get("SUPABASE_URL")!;
  const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
  const anon = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, { auth: { persistSession: false } });

  let body: { code?: string; name?: string; email?: string; password?: string };
  try { body = await req.json(); } catch { return json({ error: "Bad request" }, 400); }
  const code = (body.code ?? "").trim().toUpperCase();
  const name = (body.name ?? "").trim().slice(0, 40);
  const email = (body.email ?? "").trim().toLowerCase();
  const password = body.password ?? "";
  if (!code || !name || !email || password.length < 8) return json({ error: "Fill in everything (password at least 8 characters)." }, 400);

  const { data: cfg, error: cfgErr } = await admin.rpc("hf_server_config", { p_key: "invite_hash" });
  if (cfgErr || !cfg) return json({ error: "Server not ready" }, 500);
  if ((await sha256(code)) !== cfg) return json({ error: "That invite code is wrong." }, 403);

  const { data: members } = await admin.from("hf_members").select("user_id");
  const memberIds = (members ?? []).map((m: { user_id: string }) => m.user_id);

  let userId: string | null = null;
  const created = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (created.data?.user) {
    userId = created.data.user.id;
  } else {
    const signed = await anon.auth.signInWithPassword({ email, password });
    if (signed.error || !signed.data.user) {
      return json({ error: "That email already has an account. Use its existing password." }, 401);
    }
    userId = signed.data.user.id;
  }

  if (memberIds.includes(userId)) return json({ ok: true, already: true });
  if (memberIds.length >= 8) {
    if (created.data?.user) await admin.auth.admin.deleteUser(userId);
    return json({ error: "The household is full." }, 403);
  }
  const { error: insErr } = await admin.from("hf_members").insert({ user_id: userId, name });
  if (insErr) return json({ error: insErr.message }, 500);
  await admin.from("hf_profiles").insert({ user_id: userId });
  return json({ ok: true });
});

// Home Food: turn ONE YouTube video (or text Heinrich pastes) into a recipe draft.
// Uses Google's free Gemini API tier (GEMINI_API_KEY secret): it watches the public video itself.
// Rule: only what the video says. Never invent a recipe. Missing amounts come back as null so the app asks.
import { createClient } from "npm:@supabase/supabase-js@2.49.1";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (b: unknown, status = 200) =>
  new Response(JSON.stringify(b), { status, headers: { ...cors, "Content-Type": "application/json" } });

function videoId(u: string): string | null {
  const m = u.match(/(?:youtu\.be\/|v=|shorts\/|embed\/|live\/)([A-Za-z0-9_-]{11})/);
  return m ? m[1] : null;
}

const UA = "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36";

async function youtubeText(id: string) {
  let title = "", channel = "", description = "", transcript = "", seconds = 0;
  // oEmbed: title + channel, works reliably.
  try {
    const o = await fetch(`https://www.youtube.com/oembed?format=json&url=https://www.youtube.com/watch?v=${id}`);
    if (o.ok) { const j = await o.json(); title = j.title ?? ""; channel = j.author_name ?? ""; }
  } catch { /* ignore */ }
  // Optional: YouTube Data API for the full description (set YOUTUBE_API_KEY secret to use it).
  const ytKey = Deno.env.get("YOUTUBE_API_KEY");
  if (ytKey) {
    try {
      const r = await fetch(`https://www.googleapis.com/youtube/v3/videos?part=snippet&id=${id}&key=${ytKey}`);
      const j = await r.json();
      const s = j.items?.[0]?.snippet;
      if (s) { description = s.description ?? ""; title ||= s.title; channel ||= s.channelTitle; }
    } catch { /* ignore */ }
  }
  // Watch page: description + captions (best effort; YouTube sometimes blocks servers).
  try {
    const r = await fetch(`https://www.youtube.com/watch?v=${id}&hl=en`, { headers: { "User-Agent": UA, "Accept-Language": "en", Cookie: "CONSENT=YES+1" } });
    const html = await r.text();
    const m = html.match(/ytInitialPlayerResponse\s*=\s*(\{.+?\})\s*;\s*(?:var\s|<\/script>)/s);
    if (m) {
      const p = JSON.parse(m[1]);
      description ||= p.videoDetails?.shortDescription ?? "";
      seconds = Number(p.videoDetails?.lengthSeconds ?? 0);
      const tracks: { baseUrl: string; languageCode: string; kind?: string }[] =
        p.captions?.playerCaptionsTracklistRenderer?.captionTracks ?? [];
      const t = tracks.find((x) => x.languageCode?.startsWith("en") && x.kind !== "asr") ??
        tracks.find((x) => x.languageCode?.startsWith("en")) ?? tracks[0];
      if (t?.baseUrl) {
        const c = await fetch(t.baseUrl + "&fmt=json3", { headers: { "User-Agent": UA } });
        if (c.ok) {
          const cj = await c.json().catch(() => null);
          const ev = (cj?.events ?? []) as { tStartMs?: number; segs?: { utf8: string }[] }[];
          transcript = ev.filter((e) => e.segs).map((e) =>
            `[${Math.floor((e.tStartMs ?? 0) / 1000)}s] ${e.segs!.map((s) => s.utf8).join("").replace(/\n/g, " ")}`
          ).join("\n");
        }
      }
    }
  } catch { /* ignore */ }
  return { title, channel, description, transcript, seconds };
}

const SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["is_recipe", "problem", "name", "servings", "minutes", "ingredients", "steps", "kcal", "protein", "carbs", "fat", "allergens", "questions"],
  properties: {
    is_recipe: { type: "boolean" },
    problem: { type: ["string", "null"] },
    name: { type: "string" },
    servings: { type: ["integer", "null"] },
    minutes: { type: ["integer", "null"] },
    ingredients: {
      type: "array",
      items: {
        type: "object", additionalProperties: false, required: ["name", "qty", "unit", "note"],
        properties: {
          name: { type: "string" },
          qty: { type: ["number", "null"] },
          unit: { type: "string", enum: ["g", "ml", ""] },
          note: { type: ["string", "null"] },
        },
      },
    },
    steps: {
      type: "array",
      items: {
        type: "object", additionalProperties: false, required: ["t", "text"],
        properties: { t: { type: ["integer", "null"] }, text: { type: "string" } },
      },
    },
    kcal: { type: "integer" },
    protein: { type: "number" },
    carbs: { type: "number" },
    fat: { type: "number" },
    allergens: { type: "array", items: { type: "string", enum: ["Peanuts", "Tree nuts", "Dairy", "Eggs", "Gluten", "Soy", "Shellfish", "Fish", "Sesame"] } },
    questions: { type: "array", items: { type: "string" } },
  },
};

const SYSTEM = `You turn ONE cooking video (the video itself, or its title, description and transcript) into a recipe card for a South African home cook.
Strict rules:
- Use only what the video says or shows in the text given. Never add ingredients, steps or amounts that are not there. Never invent a different recipe.
- If the text has no recipe (not a cooking video, or nothing usable), set is_recipe false and explain in problem.
- Ingredient names: short, plain, singular-style shop names in English (e.g. "Chicken thighs", "Onions", "Cream", "Cheddar"). Salt, pepper and water may be listed with qty null.
- Convert every amount to grams (unit "g"), millilitres ("ml") or a count (unit ""). Cups: 250 ml. Tbsp: 15 ml. Tsp: 5 ml. For solids given in cups/spoons, convert to grams with a normal density. A count like "2 onions" is qty 2 unit "". 
- If the video gives no amount for an ingredient, set qty null, keep the video's words in note (e.g. "a splash"), and add a short question to questions.
- servings: what the video says; null if not said (then add a question).
- steps: short, in order, plain English, each with t = the second in the video where it happens (from the [Ns] marks), or null.
- kcal, protein, carbs, fat: your best estimate PER SERVING worked out from the listed ingredients and amounts (use the video's servings, or 2 if unknown).
- allergens: only from the given list, based on the ingredients.`;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "POST only" }, 405);

  const auth = req.headers.get("Authorization") ?? "";
  const user = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
    global: { headers: { Authorization: auth } }, auth: { persistSession: false },
  });
  const { data: ok } = await user.rpc("hf_is_member");
  if (!ok) return json({ error: "Sign in first." }, 401);

  const apiKey = Deno.env.get("GEMINI_API_KEY");
  if (!apiKey) return json({ error: "The recipe reader isn't switched on yet (GEMINI_API_KEY missing in Supabase secrets)." }, 503);
  const model = Deno.env.get("GEMINI_MODEL") ?? "gemini-3.8-flash";

  let body: { url?: string; text?: string };
  try { body = await req.json(); } catch { return json({ error: "Bad request" }, 400); }
  const url = (body.url ?? "").trim();
  const pasted = (body.text ?? "").trim().slice(0, 60000);
  const id = url ? videoId(url) : null;
  if (url && !id) return json({ error: "That doesn't look like a YouTube link." }, 400);
  if (!id && !pasted) return json({ error: "Send a YouTube link or paste the recipe text." }, 400);

  async function gemini(parts: unknown[]) {
    const call = (schema: boolean) => fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: "POST",
      headers: { "x-goog-api-key": apiKey!, "Content-Type": "application/json" },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: SYSTEM + (schema ? "" : "\n\nReply with ONLY a JSON object with these fields: " + JSON.stringify(SCHEMA.properties)) }] },
        contents: [{ role: "user", parts }],
        generationConfig: { responseMimeType: "application/json", ...(schema ? { responseJsonSchema: SCHEMA } : {}), mediaResolution: "MEDIA_RESOLUTION_LOW", temperature: 0.2 },
      }),
    });
    let r = await call(true);
    if (r.status === 400) r = await call(false); // older models: no JSON schema support
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(`gemini ${r.status}: ${JSON.stringify(j).slice(0, 300)}`);
    // deno-lint-ignore no-explicit-any
    const text = (j.candidates?.[0]?.content?.parts ?? []).map((p: any) => p.text ?? "").join("");
    const m = text.match(/\{[\s\S]*\}/);
    if (!m) throw new Error("gemini: no JSON in reply");
    return JSON.parse(m[0]);
  }

  // deno-lint-ignore no-explicit-any
  const done = (r: any, meta: { channel?: string; title?: string }, how: string) => {
    if (!r.is_recipe) return json({ error: r.problem || "That video doesn't seem to have a recipe in it." }, 422);
    return json({ recipe: { ...r, channel: meta.channel || null, title: meta.title || null,
      video_url: id ? `https://www.youtube.com/watch?v=${id}` : null, video_id: id }, how });
  };

  // 1. Let Gemini watch the video itself (public videos only).
  let meta = { title: "", channel: "" };
  if (id) {
    try {
      const o = await fetch(`https://www.youtube.com/oembed?format=json&url=https://www.youtube.com/watch?v=${id}`);
      if (o.ok) { const j = await o.json(); meta = { title: j.title ?? "", channel: j.author_name ?? "" }; }
    } catch { /* ignore */ }
    try {
      const r = await gemini([
        { text: "Make the recipe card from this cooking video." + (pasted ? `\n\nExtra text from the same video:\n${pasted}` : "") },
        { file_data: { file_uri: `https://www.youtube.com/watch?v=${id}` } },
      ]);
      return done(r, meta, "video");
    } catch (e) { console.error("watch failed", e); }
  }

  // 2. Fall back to the video's description + captions (or pasted text).
  const yt = id ? await youtubeText(id) : { title: "", channel: "", description: "", transcript: "", seconds: 0 };
  const source = [
    yt.title && `TITLE: ${yt.title}`,
    yt.channel && `CHANNEL: ${yt.channel}`,
    yt.description && `DESCRIPTION:\n${yt.description}`,
    yt.transcript && `TRANSCRIPT:\n${yt.transcript.slice(0, 120000)}`,
    pasted && `TEXT PASTED BY THE USER (from the same video):\n${pasted}`,
  ].filter(Boolean).join("\n\n");

  if (!yt.description && !yt.transcript && !pasted) {
    return json({ need_text: true, title: yt.title, channel: yt.channel,
      error: "YouTube didn't let me read this video's description or captions. Open the video, copy the description (or the recipe from the comments), and paste it here." }, 200);
  }

  try {
    const r = await gemini([{ text: source }]);
    return done(r, { channel: yt.channel || meta.channel, title: yt.title || meta.title }, "text");
  } catch (e) {
    console.error(e);
    return json({ error: "The recipe reader had a problem (maybe the free daily limit). Try again later, or paste the recipe text." }, 502);
  }
});

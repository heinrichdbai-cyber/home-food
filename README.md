# Larder (was Home Food)

Heinrich's personal food app (installable PWA): recipe book built only from YouTube videos he sends, weekly plan (breakfast, lunch, supper, snack), calorie tracking, pantry, shopping list (plan minus pantry, scaled to people fed) with a budget across Checkers, Pick n Pay and Woolies.

- Stack: Vite + React + TypeScript PWA, Supabase (personal "tuis" project, all objects `hf_*`), Netlify.
- Recipe reader: edge function `hf-recipe` uses Google's free Gemini API tier (secret `GEMINI_API_KEY`, optional `GEMINI_MODEL`). Gemini watches the public video; fallback reads the description/captions; otherwise the app asks to paste the recipe text. It never invents recipes.
- Joining: edge function `hf-join` with the invite code (hash in `hf_private.config`). An existing tuis login (e.g. Glint) can join with its own password.
- Android: install the app, then Share a YouTube video to Home Food (`/share` share target).

Build: `npm install && npm run build`. Database: `supabase/migrations/`.

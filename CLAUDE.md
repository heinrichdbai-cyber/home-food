# Claude instructions

- Personal app (not Stoepboard client work). Supabase project zkqojsxqgxxcqrkgcdjm ("tuis", shared with Glint and a household app): only touch `hf_*` objects and `hf_private`.
- Keep it FREE: no paid APIs. The recipe reader uses the Gemini free tier.
- Never let the app invent recipes: recipes only come from a video Heinrich sends (or text he pastes from it).
- Run `npm run build` before pushing. Database changes go in a new file in `supabase/migrations/`.

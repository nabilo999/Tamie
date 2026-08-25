# Supabase setup

1. Open the Supabase project SQL Editor.
2. For a fresh launch reset, run only `migrations/20260825_overhaul_core_schema.sql`.
   - The older `20260721_*` and `20260726_*` migrations describe the MVP schema and should be skipped after a full reset.
   - Only use the older files if you are rebuilding the legacy MVP database for comparison.
3. In **Authentication → Providers**, enable Google. Configure the Site URL and add both `http://localhost:5173` and the production URL to Redirect URLs.
4. Create a dedicated Google OAuth Web client, add `https://<project-ref>.supabase.co/auth/v1/callback` as its authorized redirect URI, then enter its client ID and secret in Supabase's Google provider settings.

The browser uses only `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY`. Never put a Supabase service-role key in Vite environment variables.

See `DATABASE_OVERHAUL.md` for the table breakdown, rollout order, and Stripe notes.

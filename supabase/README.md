# Supabase setup

1. Open the Supabase project SQL Editor.
2. Run `migrations/20260721_auth_and_storage.sql` once.
3. In **Authentication → Providers**, enable Google. Configure the Site URL and add both `http://localhost:5173` and the production URL to Redirect URLs.
4. Create a dedicated Google OAuth Web client, add `https://<project-ref>.supabase.co/auth/v1/callback` as its authorized redirect URI, then enter its client ID and secret in Supabase's Google provider settings.

The browser uses only `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY`. Never put a Supabase service-role key in Vite environment variables.

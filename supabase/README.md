# Supabase setup

Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` in the frontend environment. Use the active project URL and its browser publishable key. Restart Vite or rebuild after changing these values.

## Database

For a project using the launch schema, apply [the transactional save migration](migrations/20261130_save_plan_snapshot.sql) in SQL Editor. It adds the authenticated save function and a preference field for liked designs. Existing plans are read from the same tables.

For a fresh project, apply [the launch schema](migrations/20260825_overhaul_core_schema.sql) first, then the transactional save migration. For an older launch database missing API grants, apply [the grants hotfix](migrations/20260825_fix_launch_schema_grants.sql) before the save migration. The July migrations belong to the earlier MVP schema.

## Account sign-in

Enable Email under Authentication → Providers and allow new users if registration is open. Set the production Site URL and allow the development and production app origins under Redirect URLs. Email confirmation and password recovery use those addresses. After checking email sign-in, disable the Google account provider in the dashboard. Google Calendar export uses a separate calendar authorization.

Existing Google users can choose **Forgot password?** for their existing account email to set a password and keep their library. Verify delivery for both confirmation and recovery emails in the deployed project.

## Local verification

Run `npm test` for the PostgreSQL save and access-policy regression checks, `npm run lint` for source checks and `npm run build` for TypeScript and the production bundle.

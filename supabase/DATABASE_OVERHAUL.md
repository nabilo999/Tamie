# Tamie Database Overhaul

This is the launch-ready direction for replacing the current bare-bones Supabase model. Since you are resetting the database and do not need to preserve existing saved plans, use the fresh reset path below.

## What is wrong today

The app currently saves each schedule/template as one row in `planner_documents` with two big JSON fields: `planner_config` and `events`. That is quick for an MVP, but it does not scale well because:

- schedules, itineraries, templates, and community designs are all mixed together;
- individual blocks cannot be queried, deduped, shared, liked, or analyzed cleanly;
- collaboration and public community publishing have nowhere obvious to live;
- Stripe needs subscription/entitlement tables, but should not touch planner JSON;
- future calendar sync/export history needs real records instead of temporary browser state.

## New table map

Core identity:

- `profiles`: one row per Supabase auth user. Display name, username, avatar, timezone, selected shell, profile copy.
- `user_preferences`: planner defaults and notification settings.
- `shells`: available block dispenser styles.
- `user_shells`: which shells a user has unlocked.

Planner data:

- `plans`: the parent object for weekly schedules, trip itineraries, reusable templates, and one-time event drafts.
- `plan_days`: the labels/dates/lane order for a plan. Weekly plans use Monday-Sunday; itineraries can use actual trip dates.
- `plan_items`: the actual activity blocks. This is where `activityName`, `color`, `dayIndex`, `startMinute`, and `durationMinutes` move out of JSON.
- `plan_members`: future-proofing for collaboration/shared editing.

Community:

- `community_posts`: published posts/designs in the Tamie community feed. A post can point to a public plan.
- `community_comments`: comments on published community posts.
- `community_reactions`: likes.
- `community_saves`: saved community designs/templates per user.

Calendar:

- `calendar_connections`: optional future saved provider connection metadata. Do not store raw OAuth access tokens here.
- `calendar_exports`: history/status of Google or Outlook exports.

Billing and Stripe:

- `billing_customers`: maps a Tamie user to `stripe_customer_id`.
- `billing_prices`: public product/price rows synced from Stripe.
- `billing_subscriptions`: subscription status synced from Stripe webhooks.
- `billing_invoices`: invoice/payment history synced from Stripe.
- `billing_entitlements`: app-level feature flags, such as `premium_templates` or `extra_shells`.
- `stripe_webhook_events`: idempotency log so each Stripe event is processed once.

Analytics:

- `app_events`: lightweight product events, such as `plan_created`, `plan_exported`, or `community_template_saved`.

## How to run it after a full reset

1. Open your Supabase project.
2. Reset the database from the Supabase dashboard.
3. Go to SQL Editor.
4. Paste and run only `supabase/migrations/20260825_overhaul_core_schema.sql`.
5. Do not run the older `20260721_*` or `20260726_*` files on a reset. Those were the MVP schema.
6. Confirm these tables exist: `profiles`, `plans`, `plan_days`, `plan_items`, `community_posts`, `billing_customers`, `billing_subscriptions`, and `billing_entitlements`.
7. Confirm the fresh schema is empty and ready:

```sql
select kind, count(*) from public.plans group by kind order by kind;
select count(*) from public.plan_items;
```

Both queries should return either zero rows or `0` counts on a fully reset database.

The frontend now reads/writes the launch schema directly. `planner_documents` is intentionally not part of the launch schema.

## Frontend implementation

The current app implementation should use:

- `profiles` for account display data and selected shell.
- `user_preferences` for planner defaults and toggles.
- `user_shells` for unlocks.
- `plans` for schedule/template/itinerary parent records.
- `plan_days` for schedule columns or itinerary days.
- `plan_items` for individual scheduled blocks.

Still future work:

- Move the hardcoded community designs into `community_posts` joined to public `plans`.
- When Stripe is added, create checkout/customer-portal sessions from a Supabase Edge Function, then let Stripe webhooks update the billing tables.

## Stripe rules

Do not save card numbers, card brands, payment methods, or bank/payment details in Tamie tables. Save only Stripe IDs and derived access state:

- `stripe_customer_id`
- `stripe_subscription_id`
- `stripe_price_id`
- invoice URLs/PDF URLs from Stripe
- app entitlement keys in `billing_entitlements`

Stripe webhooks should be the only writer for subscription, invoice, price, and entitlement changes. The browser should only read its own billing state.

## Practical next step

The next cleanup task is to move the Supabase calls currently in `src/App.tsx` into a small data-access layer:

- `loadUserPlans()`
- `savePlanSnapshot()`
- `deletePlan()`
- `renamePlan()`
- `publishCommunityPost()`
- `saveCommunityPostAsTemplate()`

That keeps the UI components from knowing whether data lives in one JSON row or normalized planner tables.

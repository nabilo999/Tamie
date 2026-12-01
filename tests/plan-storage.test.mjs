import assert from 'node:assert/strict'
import { readdir, readFile } from 'node:fs/promises'
import test from 'node:test'
import { PGlite } from '@electric-sql/pglite'
import { citext } from '@electric-sql/pglite/contrib/citext'
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto'

test('authenticated saves, retries, editing, rollback and account isolation', async () => {
  const db = new PGlite({ extensions: { citext, pgcrypto } })
  try {
    await db.exec(`
      create role authenticated; create role service_role; create role anon;
      create schema auth; create table auth.users(id uuid primary key);
      create function auth.uid() returns uuid language sql stable as
        $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
      grant usage on schema auth to authenticated, anon;
    `)
    const migrationDir = new URL('../supabase/migrations/', import.meta.url)
    const migrations = (await readdir(migrationDir)).filter(name => name.endsWith('.sql')).sort()
    const versions = migrations.map(name => name.split('_')[0])
    assert.equal(new Set(versions).size, migrations.length, 'Each Supabase migration needs a unique version')
    for (const file of migrations) {
      await db.exec(await readFile(new URL(file, migrationDir), 'utf8'))
    }
    const owner = crypto.randomUUID()
    const other = crypto.randomUUID()
    await db.query('insert into auth.users values ($1), ($2)', [owner, other])
    await db.exec('set role authenticated')
    const login = async (id) => {
      await db.query("select set_config('request.jwt.claim.sub', $1, false)", [id])
      await db.exec('insert into profiles default values')
    }
    await login(owner)
    const id = crypto.randomUUID()
    const request = crypto.randomUUID()
    const block = { id: 'study', activityName: 'Study', color: '#aaaaaa', dayIndex: 0, startMinute: 480, durationMinutes: 45 }
    const plan = {
      kind: 'itinerary', name: 'Trip', timezone: 'UTC', allowOverlap: false, showTimeOnBlock: true,
      config: { mode: 'itinerary', title: 'Trip Itinerary', dayLabels: ['Sat', 'Sun'], startHour: 8, endHour: 22, startDate: '2026-12-05', endDate: '2026-12-06' },
      events: [block],
    }
    const save = async (body, token, revision = null, planId = id) => {
      const result = await db.query('select public.save_plan_snapshot($1,$2,$3,$4) as plan', [planId, token, revision, JSON.stringify(body)])
      return result.rows[0].plan
    }
    const first = await save(plan, request)
    assert.equal(first.owner_id, owner)
    assert.equal(first.start_date, plan.config.startDate)
    assert.equal((await save(plan, request)).updated_at, first.updated_at)
    assert.equal((await db.query('select count(*)::int as n from plan_days')).rows[0].n, 2)
    assert.equal((await db.query('select activity_name from plan_items')).rows[0].activity_name, 'Study')
    const revised = await save({ ...plan, events: [{ ...block, activityName: 'Read' }] }, crypto.randomUUID(), first.updated_at)
    await assert.rejects(save(plan, crypto.randomUUID(), first.updated_at), /changed elsewhere/)
    await assert.rejects(save({ ...plan, name: 'Broken', events: [block, block] }, crypto.randomUUID(), revised.updated_at))
    assert.equal((await db.query('select activity_name from plan_items')).rows[0].activity_name, 'Read')
    assert.equal((await db.query('select title from plans')).rows[0].title, 'Trip')
    await save({ ...plan, events: [] }, crypto.randomUUID(), revised.updated_at)
    assert.equal((await db.query('select * from plan_items')).rows.length, 0)
    await save({ ...plan, kind: 'template' }, crypto.randomUUID(), null, crypto.randomUUID())
    await login(other)
    assert.equal((await db.query('select * from plans')).rows.length, 0)
    await assert.rejects(save(plan, crypto.randomUUID(), revised.updated_at), /no longer available/)
  } finally {
    await db.close()
  }
})

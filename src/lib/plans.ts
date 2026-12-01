import { formatDurationLabel, type SavedSchedule, type PlannerViewConfig, type PlannerSettings, type ScheduledEvent } from '../types/planner'
import { supabase, type PlanRow, type PlanItemRow, type PlanDayRow } from './supabase'

const planMetadataTitle = (metadata: Record<string, unknown>, fallback: string) =>
  typeof metadata.plannerTitle === 'string' ? metadata.plannerTitle : fallback

const toSavedSchedule = (plan: PlanRow, days: PlanDayRow[], items: PlanItemRow[]): SavedSchedule | null => {
  if (plan.deleted_at || plan.archived_at || !['weekly', 'itinerary', 'template'].includes(plan.kind)) return null
  const sortedDays = [...days].sort((first, second) => first.sort_order - second.sort_order || first.day_index - second.day_index)
  const dayLabels = sortedDays.map((day) => day.label)
  if (!dayLabels.length || plan.start_hour < 0 || plan.end_hour > 24 || plan.end_hour <= plan.start_hour) return null

  const config: PlannerViewConfig = {
    startDate: plan.start_date ?? undefined,
    endDate: plan.end_date ?? undefined,
    mode: plan.kind === 'itinerary' || plan.metadata.plannerMode === 'itinerary' ? 'itinerary' : 'weekly',
    dayLabels,
    startHour: plan.start_hour,
    endHour: plan.end_hour,
    title: planMetadataTitle(plan.metadata, plan.kind === 'itinerary' ? 'Trip Itinerary' : 'Weekly Schedule'),
  }
  const totalMinutes = (config.endHour - config.startHour) * 60
  const events = items
    .filter((item) => !item.deleted_at)
    .sort((first, second) => first.day_index - second.day_index || first.start_minute - second.start_minute || first.sort_order - second.sort_order)
    .map((item): ScheduledEvent => ({
      id: item.client_key ?? item.id,
      activityName: item.activity_name,
      color: item.color,
      durationMinutes: item.duration_minutes,
      durationLabel: formatDurationLabel(item.duration_minutes),
      dayIndex: item.day_index,
      hourIndex: Math.floor((item.start_minute - config.startHour * 60) / 60),
      startMinute: item.start_minute,
    }))

  if (!events.every((event) => event.durationMinutes > 0 && event.durationMinutes <= totalMinutes && event.dayIndex >= 0 && event.dayIndex < dayLabels.length && event.startMinute >= config.startHour * 60 && event.startMinute + event.durationMinutes <= config.endHour * 60)) return null
  return { id: plan.id, name: plan.title, savedAt: plan.updated_at, config, events,
    settings: { allowOverlap: plan.allow_overlap, showTimeOnBlock: plan.show_time_on_block },
    sourceCommunityDesign: typeof plan.metadata.sourceCommunityDesign === 'string' ? plan.metadata.sourceCommunityDesign : undefined,
  }
}

async function selectAll<T extends { id: string }>(table: string, userId: string, query: string) {
  const rows: T[] = []
  for (;;) {
    const cursor = rows.length ? `&id=gt.${rows[rows.length - 1].id}` : ''
    const page = await supabase.select<T>(table, userId, `${query}&order=id&limit=500${cursor}`)
    if (!page.length) return rows
    rows.push(...page)
  }
}

export async function loadLibrary(userId: string) {
  const plans = await selectAll<PlanRow>('plans', userId, `select=*&owner_id=eq.${userId}&kind=in.(weekly,itinerary,template)&deleted_at=is.null&archived_at=is.null`)
  plans.sort((a, b) => b.updated_at.localeCompare(a.updated_at))
  const schedules: SavedSchedule[] = []
  const templates: SavedSchedule[] = []
  let incomplete = 0
  for (let index = 0; index < plans.length; index += 40) {
    const group = plans.slice(index, index + 40)
    const filter = `select=*&plan_id=in.(${group.map(plan => plan.id).join(',')})`
    const [days, items] = await Promise.all([
      selectAll<PlanDayRow>('plan_days', userId, filter),
      selectAll<PlanItemRow>('plan_items', userId, filter + '&deleted_at=is.null'),
    ])
    for (const plan of group) {
      const saved = toSavedSchedule(plan, days.filter(day => day.plan_id === plan.id), items.filter(item => item.plan_id === plan.id))
      if (saved) (plan.kind === 'template' ? templates : schedules).push(saved)
      else incomplete++
    }
  }
  return { schedules, templates, incomplete }
}

export async function savePlan(userId: string, id: string, requestId: string, expectedUpdate: string | null,
  name: string, template: boolean, config: PlannerViewConfig, events: ScheduledEvent[], settings: PlannerSettings,
  sourceCommunityDesign?: string): Promise<SavedSchedule> {
  const row = await supabase.rpc<PlanRow>('save_plan_snapshot', userId, {
    plan_id_input: id, request_id: requestId, expected_update: expectedUpdate,
    snapshot: { name, kind: template ? 'template' : config.mode, config, events, ...settings,
      sourceCommunityDesign, timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC' },
  })
  return { id: row.id, name: row.title, config, events, settings, savedAt: row.updated_at,
    sourceCommunityDesign: typeof row.metadata.sourceCommunityDesign === 'string' ? row.metadata.sourceCommunityDesign : undefined }
}

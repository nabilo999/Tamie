import { formatDurationLabel, type PlannerSettings, type PlannerViewConfig, type SavedSchedule, type ScheduledEvent } from '../types/planner'

const record = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)
const integer = (value: unknown, min: number, max: number): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max

export function readPlanFile(text: string): { config: PlannerViewConfig; events: ScheduledEvent[]; settings?: PlannerSettings } {
  const data: unknown = JSON.parse(text)
  if (!record(data) || data.format !== 'tamie-plan-v1' || !record(data.config) || !Array.isArray(data.events)) {
    throw new Error('Choose a schedule file shared from the Tamie library.')
  }
  const { mode, dayLabels, startHour, endHour, title, startDate, endDate } = data.config
  if ((mode !== 'weekly' && mode !== 'itinerary') || !Array.isArray(dayLabels) || !dayLabels.length ||
    !dayLabels.every(label => typeof label === 'string') || typeof title !== 'string' ||
    !integer(startHour, 0, 23) || !integer(endHour, startHour + 1, 24)) throw new Error('The schedule has invalid days or hours.')
  const validDate = (date: unknown): date is string => typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date) && !Number.isNaN(Date.parse(date))
  if ((startDate != null && !validDate(startDate)) || (endDate != null && !validDate(endDate))) throw new Error('The itinerary dates are invalid.')
  const events = data.events.map((entry): ScheduledEvent => {
    if (!record(entry) || typeof entry.activityName !== 'string' || !entry.activityName.trim() ||
      typeof entry.color !== 'string' || !/^#[0-9a-f]{6}$/i.test(entry.color) ||
      !integer(entry.dayIndex, 0, dayLabels.length - 1) || !integer(entry.startMinute, startHour * 60, endHour * 60 - 1) ||
      !integer(entry.durationMinutes, 1, endHour * 60 - entry.startMinute)) throw new Error('The file contains an invalid scheduled block.')
    return { id: crypto.randomUUID(), activityName: entry.activityName, color: entry.color, dayIndex: entry.dayIndex,
      startMinute: entry.startMinute, hourIndex: Math.floor(entry.startMinute / 60) - startHour,
      durationMinutes: entry.durationMinutes, durationLabel: formatDurationLabel(entry.durationMinutes) }
  })
  const prefs = data.settings
  const settings = record(prefs) && typeof prefs.allowOverlap === 'boolean' && typeof prefs.showTimeOnBlock === 'boolean'
    ? { allowOverlap: prefs.allowOverlap, showTimeOnBlock: prefs.showTimeOnBlock } : undefined
  return { settings, config: { mode, dayLabels, startHour, endHour, title, startDate: startDate ?? undefined, endDate: endDate ?? undefined }, events }
}

export async function sharePlanFile(item: SavedSchedule) {
  const contents = JSON.stringify({ format: 'tamie-plan-v1', config: item.config, events: item.events, settings: item.settings })
  const file = new File([contents], item.name + '.tamie.json', { type: 'application/json' })
  if (navigator.canShare?.({ files: [file] })) {
    await navigator.share({ title: item.name, files: [file] })
    return
  }
  const link = document.createElement('a')
  link.href = URL.createObjectURL(file)
  link.download = file.name
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(link.href), 60000)
}

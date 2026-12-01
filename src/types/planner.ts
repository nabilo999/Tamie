export const DAYS = [
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
  'Sunday',
] as const

export const START_HOUR = 8
export const END_HOUR = 22
export const HOUR_COUNT = END_HOUR - START_HOUR
export const TOTAL_SCHEDULE_MINUTES = HOUR_COUNT * 60
export const SNAP_INTERVAL_MINUTES = 15
export const SCHEDULE_SNAP_SLOT_COUNT = TOTAL_SCHEDULE_MINUTES / SNAP_INTERVAL_MINUTES
export const MIN_DURATION_MINUTES = 10
export const MAX_DURATION_MINUTES = TOTAL_SCHEDULE_MINUTES
export const PHYSICS_TASK_WIDTH = 128
export const PHYSICS_TASK_HEIGHT = 40

export type DayName = (typeof DAYS)[number]

export type TaskDraft = {
  activityName: string
  color: string
  durationMinutes: number
  durationLabel: string
}

export type PhysicsTask = TaskDraft & {
  id: string
  width: number
  height: number
  x: number
  y: number
  angle: number
  isDragging: boolean
}

export type ScheduledEvent = TaskDraft & {
  id: string
  dayIndex: number
  hourIndex: number
  startMinute: number
}

export type PlannerSettings = {
  showTimeOnBlock: boolean
  allowOverlap: boolean
}

export type PlannerMode = 'weekly' | 'itinerary'

export type PlannerViewConfig = {
  startDate?: string
  endDate?: string
  mode: PlannerMode
  dayLabels: string[]
  startHour: number
  endHour: number
  title: string
}

export type SavedSchedule = {
  id: string
  name: string
  settings?: PlannerSettings
  sourceCommunityDesign?: string
  savedAt: string
  config: PlannerViewConfig
  events: ScheduledEvent[]
}

export type OneTimeCalendarEvent = {
  title: string
  start: Date
  end: Date
}

export type FactoryRect = {
  left: number
  top: number
  width: number
  height: number
}

export type FactoryLayout = {
  width: number
  height: number
  machine: FactoryRect
  conveyor: FactoryRect
}

export type DispenserType = 'cannon' | 'conveyor' | 'conveyor-belt' | 'alien'

export type ViewportRect = {
  left: number
  top: number
  width: number
  height: number
}

export type ScheduleSnap = {
  dayIndex: number
  hourIndex: number
  startMinute: number
  targetRect: ViewportRect
}

export const formatHour = (hour: number) => {
  const normalized = hour % 24
  const suffix = normalized >= 12 ? 'PM' : 'AM'
  const hour12 = normalized % 12 === 0 ? 12 : normalized % 12

  return `${hour12} ${suffix}`
}

export const getMaxScheduleStartOffset = (durationMinutes: number, totalMinutes = TOTAL_SCHEDULE_MINUTES) =>
  Math.max(
    0,
    Math.floor((totalMinutes - durationMinutes) / SNAP_INTERVAL_MINUTES) *
      SNAP_INTERVAL_MINUTES,
  )

export const snapScheduleStartOffset = (offsetMinutes: number, durationMinutes: number, totalMinutes = TOTAL_SCHEDULE_MINUTES) => {
  const maxStartOffset = getMaxScheduleStartOffset(durationMinutes, totalMinutes)
  const clampedOffset = Math.min(Math.max(offsetMinutes, 0), maxStartOffset)

  return Math.round(clampedOffset / SNAP_INTERVAL_MINUTES) * SNAP_INTERVAL_MINUTES
}

export const formatDurationLabel = (minutes: number) => {
  const hours = Math.floor(minutes / 60)
  const remainder = minutes % 60

  if (hours === 0) {
    return `${remainder}m`
  }

  if (remainder === 0) {
    return `${hours}h`
  }

  return `${hours}h ${remainder}m`
}

export const parseDurationInput = (rawValue: string) => {
  const value = rawValue.trim().toLowerCase()

  if (!value) {
    return null
  }

  const clockMatch = value.match(/^(\d{1,2}):([0-5]\d)$/)

  if (clockMatch) {
    return Number(clockMatch[1]) * 60 + Number(clockMatch[2])
  }

  const minuteOnlyMatch = value.match(/^(\d+(?:\.\d+)?)\s*(m|min|mins|minute|minutes)$/)

  if (minuteOnlyMatch) {
    return Math.round(Number(minuteOnlyMatch[1]))
  }

  const hourOnlyMatch = value.match(/^(\d+(?:\.\d+)?)\s*(h|hr|hrs|hour|hours)?$/)

  if (hourOnlyMatch) {
    return Math.round(Number(hourOnlyMatch[1]) * 60)
  }

  const mixedMatch = value.match(
    /^(?:(\d+(?:\.\d+)?)\s*(?:h|hr|hrs|hour|hours))?\s*(?:(\d+(?:\.\d+)?)\s*(?:m|min|mins|minute|minutes))?$/,
  )

  if (mixedMatch && (mixedMatch[1] || mixedMatch[2])) {
    return Math.round(Number(mixedMatch[1] ?? 0) * 60 + Number(mixedMatch[2] ?? 0))
  }

  return null
}

export const isValidDuration = (minutes: number | null, maximum = MAX_DURATION_MINUTES): minutes is number =>
  minutes !== null &&
  Number.isFinite(minutes) &&
  minutes >= MIN_DURATION_MINUTES &&
  minutes <= maximum

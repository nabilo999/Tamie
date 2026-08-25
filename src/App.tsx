import { FormEvent, useCallback, useEffect, useRef, useState } from 'react'
import googleCalendarIcon from './assets/google_cal.png'
import outlookCalendarIcon from './assets/outlook_cal.png'
import calendarIcon from './assets/calandar.png'
import pdfIcon from './assets/pdf.png'
import settingsIcon from './assets/settings.png'
import trashCanImage from './assets/trashcan.png'
import trashCanLidImage from './assets/trashcan_lid.png'
import alienShipImage from './assets/alien_ship.png'
import conveyorShellImage from './assets/conveyor_arm_shell.png'
import conveyorBeltShellImage from './assets/shell_conveyor_belt.png'
import { BlockBuilder } from './components/BlockBuilder'
import { FactoryArea } from './components/FactoryArea'
import { ALIEN_DISPENSER_RUN_DURATION_MS } from './components/AlienDispenser'
import { CONVEYOR_RELEASE_PROGRESS } from './components/ConveyorDispenser'
import { LandingPage } from './components/LandingPage'
import { ScheduleLibraryPage } from './components/ScheduleLibraryPage'
import { WeeklySchedule } from './components/WeeklySchedule'
import { AuthWelcome, SignInDialog, useAuth } from './auth/AuthProvider'
import { useMatterWorld } from './hooks/useMatterWorld'
import { PlanDayRow, PlanItemRow, PlanRow, ProfileRow, supabase, UserPreferenceRow, UserShellRow } from './lib/supabase'
import {
  DAYS,
  formatDurationLabel,
  formatHour,
  HOUR_COUNT,
  PlannerSettings,
  PlannerViewConfig,
  DispenserType,
  PhysicsTask,
  SavedSchedule,
  ScheduledEvent,
  ScheduleSnap,
  SCHEDULE_SNAP_SLOT_COUNT,
  START_HOUR,
  TaskDraft,
  TOTAL_SCHEDULE_MINUTES,
} from './types/planner'
import {
  addEventsToCalendar,
  addOneTimeEventToCalendar,
  authorizeCalendarProvider,
  CalendarProvider,
  consumeOAuthCallback,
} from './utils/calendarIntegrations'
import { getBlockTextColor } from './utils/blockColor'

const weeklyConfig: PlannerViewConfig = {
  mode: 'weekly',
  dayLabels: DAYS.map((day) => day.slice(0, 3).toUpperCase()),
  startHour: START_HOUR,
  endHour: START_HOUR + HOUR_COUNT,
  title: 'Weekly Schedule',
}

const formatDateLabel = (date: Date) =>
  date.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })

type PlannerIconName = 'home' | 'save' | 'settings' | 'pdf' | 'calendar'

type Template = SavedSchedule

type LocalProfile = {
  displayName: string
  email: string
  bio: string
  avatarUrl: string
}

const createWeeklyConfig = (startHour: number, endHour: number): PlannerViewConfig => ({
  ...weeklyConfig,
  startHour,
  endHour,
})

const isRecord = (value: unknown): value is Record<string, unknown> => Boolean(value) && typeof value === 'object' && !Array.isArray(value)

const planMetadataTitle = (metadata: Record<string, unknown>, fallback: string) =>
  typeof metadata.plannerTitle === 'string' ? metadata.plannerTitle : fallback

const toSavedSchedule = (plan: PlanRow, days: PlanDayRow[], items: PlanItemRow[]): SavedSchedule | null => {
  if (plan.deleted_at || plan.archived_at || !['weekly', 'itinerary', 'template'].includes(plan.kind)) return null
  const sortedDays = [...days].sort((first, second) => first.sort_order - second.sort_order || first.day_index - second.day_index)
  const dayLabels = sortedDays.map((day) => day.label)
  if (!dayLabels.length || plan.start_hour < 0 || plan.end_hour > 24 || plan.end_hour <= plan.start_hour) return null

  const config: PlannerViewConfig = {
    mode: plan.kind === 'itinerary' ? 'itinerary' : 'weekly',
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
  return { id: plan.id, name: plan.title, savedAt: plan.updated_at, config, events }
}

const planKindForSnapshot = (isTemplate: boolean, config: PlannerViewConfig): PlanRow['kind'] => {
  if (isTemplate) return 'template'
  return config.mode === 'itinerary' ? 'itinerary' : 'weekly'
}

const buildPlanDaysPayload = (planId: string, config: PlannerViewConfig) =>
  config.dayLabels.map((label, dayIndex) => ({
    plan_id: planId,
    day_index: dayIndex,
    label,
    sort_order: dayIndex,
  }))

const buildPlanItemsPayload = (planId: string, events: ScheduledEvent[]) =>
  events.map((event, sortOrder) => ({
    plan_id: planId,
    client_key: event.id,
    activity_name: event.activityName,
    color: event.color,
    day_index: event.dayIndex,
    start_minute: event.startMinute,
    duration_minutes: event.durationMinutes,
    sort_order: sortOrder,
    position: { hourIndex: event.hourIndex },
  }))

const communityDesigns = [
  { title: 'The calm morning', creator: 'Maya Chen', description: 'A gentle routine for starting slow and staying focused.', colors: ['#f6ba72', '#d98f7f', '#f9e2c0'], likes: 268, events: [{ activityName: 'Morning routine', color: '#f6ba72', durationMinutes: 60, durationLabel: '1h', dayIndex: 0, hourIndex: 0, startMinute: 480 }, { activityName: 'Breakfast', color: '#d98f7f', durationMinutes: 30, durationLabel: '30m', dayIndex: 0, hourIndex: 1, startMinute: 570 }] },
  { title: 'Deep work rhythm', creator: 'Noah Okafor', description: 'Two concentrated work blocks with breathing room built in.', colors: ['#6e9ed1', '#7e73c3', '#c3def0'], likes: 421, events: [{ activityName: 'Deep work', color: '#6e9ed1', durationMinutes: 120, durationLabel: '2h', dayIndex: 1, hourIndex: 1, startMinute: 540 }, { activityName: 'Walk', color: '#7e73c3', durationMinutes: 30, durationLabel: '30m', dayIndex: 1, hourIndex: 4, startMinute: 690 }] },
  { title: 'Balanced week', creator: 'Lena Park', description: 'Movement, meals, friends, and a little room to reset.', colors: ['#78bd8b', '#e99b7b', '#f5d369'], likes: 347, events: [{ activityName: 'Gym', color: '#78bd8b', durationMinutes: 60, durationLabel: '1h', dayIndex: 2, hourIndex: 1, startMinute: 540 }, { activityName: 'Friends', color: '#e99b7b', durationMinutes: 90, durationLabel: '1h 30m', dayIndex: 5, hourIndex: 10, startMinute: 1080 }] },
  { title: 'Exam season map', creator: 'Samira Ali', description: 'A realistic study plan that protects rest and momentum.', colors: ['#a47bc7', '#668fc8', '#e2b7d3'], likes: 189, events: [{ activityName: 'Study', color: '#a47bc7', durationMinutes: 90, durationLabel: '1h 30m', dayIndex: 0, hourIndex: 2, startMinute: 600 }, { activityName: 'Homework', color: '#668fc8', durationMinutes: 60, durationLabel: '1h', dayIndex: 3, hourIndex: 3, startMinute: 660 }] },
]

type CommunityDesign = typeof communityDesigns[number]

const PlannerIcon = ({ name }: { name: PlannerIconName }) => {
  const common = { width: 19, height: 19, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.9, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const }

  if (name === 'home') return <svg {...common}><path d="m3 10 9-7 9 7v10a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1Z" /></svg>
  if (name === 'save') return <svg {...common}><path d="M5 3h12l3 3v15H5Z" /><path d="M8 3v6h8V3M8 21v-7h8v7" /></svg>
  if (name === 'settings') return <svg {...common}><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 0 0 .34 1.88l.06.06-2.12 2.12-.06-.06a1.7 1.7 0 0 0-1.88-.34 1.7 1.7 0 0 0-1.03 1.55V20.3h-3v-.09a1.7 1.7 0 0 0-1.03-1.55A1.7 1.7 0 0 0 8.8 19l-.06.06-2.12-2.12.06-.06A1.7 1.7 0 0 0 7.02 15 1.7 1.7 0 0 0 5.47 14H5.4v-3h.07A1.7 1.7 0 0 0 7.02 10 1.7 1.7 0 0 0 6.68 8.1l-.06-.06L8.74 5.9l.06.06A1.7 1.7 0 0 0 10.68 6.3a1.7 1.7 0 0 0 1.03-1.55V4.7h3v.05a1.7 1.7 0 0 0 1.03 1.55 1.7 1.7 0 0 0 1.88-.34l.06-.06 2.12 2.12-.06.06A1.7 1.7 0 0 0 19.4 10a1.7 1.7 0 0 0 1.55 1h.05v3h-.05A1.7 1.7 0 0 0 19.4 15Z" /></svg>
  if (name === 'pdf') return <svg {...common}><path d="M6 2h8l4 4v16H6Z" /><path d="M14 2v5h5M8 16h8M8 12h5" /></svg>
  return <svg {...common}><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M7 3v4M17 3v4M3 10h18M8 14h3M8 17h6" /></svg>
}

const getCssDurationMs = (element: Element | null, variableName: string, fallbackMs: number) => {
  if (!element) return fallbackMs

  const value = window.getComputedStyle(element).getPropertyValue(variableName).trim()
  const match = value.match(/^(\d*\.?\d+)(ms|s)$/)

  if (!match) return fallbackMs
  return Number(match[1]) * (match[2] === 's' ? 1000 : 1)
}

const createItineraryConfig = (startValue: string, endValue: string, startHour: number, endHour: number): PlannerViewConfig => {
  const start = new Date(`${startValue}T12:00:00`)
  const end = new Date(`${endValue}T12:00:00`)
  const labels: string[] = []
  for (const cursor = new Date(start); cursor <= end; cursor.setDate(cursor.getDate() + 1)) labels.push(formatDateLabel(cursor))
  return { mode: 'itinerary', dayLabels: labels, startHour, endHour, title: 'Trip Itinerary' }
}

const eventsOverlap = (first: ScheduledEvent, second: ScheduledEvent) => {
  if (first.dayIndex !== second.dayIndex) {
    return false
  }

  return (
    first.startMinute < second.startMinute + second.durationMinutes &&
    second.startMinute < first.startMinute + first.durationMinutes
  )
}

const isValidPlannerSnap = (snap: ScheduleSnap, durationMinutes: number, config: PlannerViewConfig) =>
  Number.isInteger(snap.dayIndex) &&
  snap.dayIndex >= 0 &&
  snap.dayIndex < config.dayLabels.length &&
  snap.startMinute >= config.startHour * 60 &&
  snap.startMinute + durationMinutes <= config.endHour * 60

type ExportEventLayout = {
  column: number
  columns: number
}

const getEventEndMinute = (event: ScheduledEvent) => event.startMinute + event.durationMinutes

const formatExportClock = (minuteOfDay: number) => {
  const hour = Math.floor(minuteOfDay / 60)
  const minute = minuteOfDay % 60
  const suffix = hour >= 12 ? 'p.m.' : 'a.m.'
  const hour12 = hour % 12 === 0 ? 12 : hour % 12

  if (minute === 0) {
    return `${hour12} ${suffix}`
  }

  return `${hour12}:${String(minute).padStart(2, '0')} ${suffix}`
}

const getExportOverlapLayouts = (
  events: ScheduledEvent[],
  allowOverlap: boolean,
  dayCount: number,
) => {
  const layouts = new Map<string, ExportEventLayout>()

  if (!allowOverlap) {
    events.forEach((event) => layouts.set(event.id, { column: 0, columns: 1 }))
    return layouts
  }

  Array.from({ length: dayCount }, (_, dayIndex) => dayIndex).forEach((dayIndex) => {
    const dayEvents = events
      .filter((event) => event.dayIndex === dayIndex)
      .sort((a, b) => a.startMinute - b.startMinute || getEventEndMinute(a) - getEventEndMinute(b))
    const clusters: ScheduledEvent[][] = []
    let currentCluster: ScheduledEvent[] = []
    let clusterEnd = -Infinity

    dayEvents.forEach((event) => {
      if (currentCluster.length === 0 || event.startMinute < clusterEnd) {
        currentCluster.push(event)
        clusterEnd = Math.max(clusterEnd, getEventEndMinute(event))
        return
      }

      clusters.push(currentCluster)
      currentCluster = [event]
      clusterEnd = getEventEndMinute(event)
    })

    if (currentCluster.length > 0) {
      clusters.push(currentCluster)
    }

    clusters.forEach((cluster) => {
      const columnEnds: number[] = []

      cluster.forEach((event) => {
        let column = columnEnds.findIndex((endMinute) => event.startMinute >= endMinute)

        if (column === -1) {
          column = columnEnds.length
          columnEnds.push(getEventEndMinute(event))
        } else {
          columnEnds[column] = getEventEndMinute(event)
        }

        layouts.set(event.id, { column, columns: 1 })
      })

      const columns = Math.max(1, columnEnds.length)
      cluster.forEach((event) => {
        const currentLayout = layouts.get(event.id)

        if (currentLayout) {
          layouts.set(event.id, { ...currentLayout, columns })
        }
      })
    })
  })

  return layouts
}

const buildScheduleExportElement = (
  events: ScheduledEvent[],
  settings: PlannerSettings,
  config: PlannerViewConfig,
) => {
  const width = 1440
  const height = 900
  const leftRail = 64
  const topRail = 66
  const rightPad = 40
  const bottomPad = 46
  const gridLeft = leftRail
  const gridTop = topRail
  const gridWidth = width - leftRail - rightPad
  const gridHeight = height - topRail - bottomPad
  const dayLabels = config.dayLabels
  const hourCount = config.endHour - config.startHour
  const totalMinutes = hourCount * 60
  const dayWidth = gridWidth / dayLabels.length
  const hourHeight = gridHeight / hourCount
  const eventInset = 8
  const layouts = getExportOverlapLayouts(events, settings.allowOverlap, dayLabels.length)
  const shell = document.createElement('section')

  shell.style.position = 'fixed'
  shell.style.left = '-10000px'
  shell.style.top = '0'
  shell.style.width = `${width}px`
  shell.style.height = `${height}px`
  shell.style.boxSizing = 'border-box'
  shell.style.overflow = 'hidden'
  shell.style.border = '1px solid #ece4da'
  shell.style.borderRadius = '12px'
  shell.style.background = '#fffdf9'
  shell.style.color = '#475569'
  shell.style.fontFamily = 'Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'

  dayLabels.forEach((day, index) => {
    const label = document.createElement('div')

    label.textContent = day
    label.style.position = 'absolute'
    label.style.left = `${gridLeft + index * dayWidth}px`
    label.style.top = '20px'
    label.style.width = `${dayWidth}px`
    label.style.textAlign = 'center'
    label.style.fontSize = '14px'
    label.style.fontWeight = '600'
    label.style.letterSpacing = '0.04em'
    shell.appendChild(label)
  })

  Array.from({ length: hourCount + 1 }, (_, index) => config.startHour + index).forEach((hour, index) => {
    const y = gridTop + index * hourHeight
    const label = document.createElement('div')
    const line = document.createElement('div')

    label.textContent = formatHour(hour)
    label.style.position = 'absolute'
    label.style.left = '0'
    label.style.top = `${y - 8}px`
    label.style.width = `${leftRail - 14}px`
    label.style.textAlign = 'right'
    label.style.fontSize = '12px'
    label.style.fontWeight = '500'
    label.style.color = '#64748b'
    label.style.whiteSpace = 'nowrap'
    shell.appendChild(label)

    line.style.position = 'absolute'
    line.style.left = `${gridLeft}px`
    line.style.top = `${y}px`
    line.style.width = `${gridWidth}px`
    line.style.height = '1px'
    line.style.background = '#e2e8f0'
    shell.appendChild(line)
  })

  dayLabels.forEach((_, index) => {
    const line = document.createElement('div')

    line.style.position = 'absolute'
    line.style.left = `${gridLeft + index * dayWidth}px`
    line.style.top = `${gridTop}px`
    line.style.width = '1px'
    line.style.height = `${gridHeight}px`
    line.style.background = '#e2e8f0'
    shell.appendChild(line)
  })

  dayLabels.slice(0, 1).forEach((_, dayIndex) => {
    Array.from({ length: totalMinutes / 15 - 1 }, (_, index) => index + 1)
      .filter((slot) => slot % 4 !== 0)
      .forEach((slot) => {
        const tick = document.createElement('div')

        tick.style.position = 'absolute'
        tick.style.left = `${gridLeft + dayIndex * dayWidth + 1}px`
        tick.style.top = `${gridTop + (slot / (totalMinutes / 15)) * gridHeight}px`
        tick.style.width = slot % 2 === 0 ? '14px' : '9px'
        tick.style.height = '1px'
        tick.style.background = '#cbd5e1'
        tick.style.borderRadius = '999px'
        shell.appendChild(tick)
      })
  })

  const rightLine = document.createElement('div')

  rightLine.style.position = 'absolute'
  rightLine.style.left = `${gridLeft + gridWidth}px`
  rightLine.style.top = `${gridTop}px`
  rightLine.style.width = '1px'
  rightLine.style.height = `${gridHeight}px`
  rightLine.style.background = '#e2e8f0'
  shell.appendChild(rightLine)

  events.forEach((event) => {
    const layout = layouts.get(event.id) ?? { column: 0, columns: 1 }
    const availableWidth = dayWidth - eventInset * 2
    const columnGap = layout.columns > 1 ? 3 : 0
    const columnWidth = (availableWidth - columnGap * (layout.columns - 1)) / layout.columns
    const eventTop = gridTop + ((event.startMinute - config.startHour * 60) / totalMinutes) * gridHeight
    const eventHeight = (event.durationMinutes / totalMinutes) * gridHeight
    const eventLeft = gridLeft + event.dayIndex * dayWidth + eventInset + (columnWidth + columnGap) * layout.column
    const eventWidth = columnWidth
    const horizontalSpace = Math.max(1, eventWidth - (eventHeight < 24 ? 4 : eventHeight < 42 ? 8 : 16))
    const verticalSpace = Math.max(1, eventHeight - (eventHeight < 24 ? 4 : eventHeight < 42 ? 8 : 16))
    const longestUnbrokenWord = Math.max(...event.activityName.split(/\s+/).map((word) => word.length), 1)
    const labelFontSize = Math.max(
      4,
      Math.min(
        17,
        settings.showTimeOnBlock && eventHeight >= 28 ? verticalSpace / 3.4 : verticalSpace / 1.15,
        horizontalSpace / Math.max(1, longestUnbrokenWord * 0.58),
      ),
    )
    const block = document.createElement('div')
    const name = document.createElement('div')

    block.style.position = 'absolute'
    block.style.left = `${eventLeft}px`
    block.style.top = `${eventTop}px`
    block.style.width = `${eventWidth}px`
    block.style.height = `${eventHeight}px`
    block.style.boxSizing = 'border-box'
    block.style.display = 'grid'
    block.style.placeItems = 'center'
    block.style.overflow = 'hidden'
    block.style.borderRadius = event.durationMinutes <= 15 ? '5px' : event.durationMinutes <= 30 ? '6px' : event.durationMinutes <= 45 ? '8px' : '10px'
    block.style.background = event.color
    block.style.padding = `${eventHeight < 24 ? 2 : eventHeight < 42 ? 4 : 8}px`
    block.style.color = getBlockTextColor(event.color)
    block.style.textAlign = 'center'
    block.style.boxShadow = '0 2px 6px rgba(86, 58, 39, 0.14)'

    name.textContent = event.activityName
    name.style.width = '100%'
    name.style.maxWidth = '100%'
    name.style.textAlign = 'center'
    name.style.fontSize = `${labelFontSize}px`
    name.style.fontWeight = '800'
    name.style.lineHeight = '1.12'
    name.style.overflowWrap = 'anywhere'
    name.style.wordBreak = 'break-word'
    name.style.whiteSpace = 'normal'

    if (settings.showTimeOnBlock && eventHeight >= 28) {
      const time = document.createElement('div')

      time.textContent = `${formatExportClock(event.startMinute)} - ${formatExportClock(getEventEndMinute(event))}`
      time.style.width = '100%'
      time.style.maxWidth = '100%'
      time.style.textAlign = 'center'
      time.style.marginTop = '2px'
      time.style.fontSize = `${Math.max(8, Math.min(12, eventHeight / 5.2))}px`
      time.style.fontWeight = '700'
      time.style.lineHeight = '1.1'
      time.style.opacity = '0.92'
      time.style.whiteSpace = 'nowrap'
      const content = document.createElement('div')
      content.style.width = '100%'
      content.style.display = 'flex'
      content.style.flexDirection = 'column'
      content.style.alignItems = 'center'
      content.style.justifyContent = 'center'
      content.append(name, time)
      block.appendChild(content)
    } else {
      block.appendChild(name)
    }

    shell.appendChild(block)
  })

  return shell
}

function App() {
  const { mode: authMode, session, signOut } = useAuth()
  const scheduleGridRef = useRef<HTMLDivElement | null>(null)
  const scheduleExportRef = useRef<HTMLElement | null>(null)
  const factoryRef = useRef<HTMLDivElement | null>(null)
  const trashRef = useRef<HTMLDivElement | null>(null)
  const manufactureTimersRef = useRef<number[]>([])

  const [scheduledEvents, setScheduledEvents] = useState<ScheduledEvent[]>([])
  const [machineActive, setMachineActive] = useState(false)
  const [isManufacturing, setIsManufacturing] = useState(false)
  const [isSettingsOpen, setIsSettingsOpen] = useState(false)
  const [isCalendarOpen, setIsCalendarOpen] = useState(false)
  const [isTrashOpen, setIsTrashOpen] = useState(false)
  const [calendarStatus, setCalendarStatus] = useState('')
  const [isSavingCalendar, setIsSavingCalendar] = useState(false)
  const [isOAuthCallback, setIsOAuthCallback] = useState(() =>
    window.location.pathname.includes('/auth/google/callback') ||
    window.location.pathname.includes('/auth/outlook/callback'),
  )
  const [activeScreen, setActiveScreen] = useState<'landing' | 'planner' | 'library' | 'community'>('landing')
  const [plannerConfig, setPlannerConfig] = useState<PlannerViewConfig>(weeklyConfig)
  const [savedSchedules, setSavedSchedules] = useState<SavedSchedule[]>([])
  const [templates, setTemplates] = useState<Template[]>([])
  const [isTemplateDraft, setIsTemplateDraft] = useState(false)
  const [landingModal, setLandingModal] = useState<'schedule' | 'scheduleTime' | 'itinerary' | 'event' | 'shells' | 'template' | 'chooseTemplate' | 'settings' | 'profile' | null>(null)
  const [dispenserType, setDispenserType] = useState<DispenserType>('conveyor')
  const [alienUnlocked, setAlienUnlocked] = useState(false)
  const [manufacturingDraft, setManufacturingDraft] = useState<TaskDraft | null>(null)
  const [itineraryError, setItineraryError] = useState('')
  const [scheduleError, setScheduleError] = useState('')
  const [oneTimeStatus, setOneTimeStatus] = useState('')
  const [isSavingOneTime, setIsSavingOneTime] = useState(false)
  const [profile, setProfile] = useState<LocalProfile>(() => {
    const saved = window.localStorage.getItem('tamie-profile')
    return saved ? JSON.parse(saved) : { displayName: 'Tamie planner', email: 'you@example.com', bio: '', avatarUrl: '' }
  })
  const [communityLikes, setCommunityLikes] = useState<Record<string, number>>(() => Object.fromEntries(communityDesigns.map((design) => [design.title, design.likes])))
  const [likedCommunity, setLikedCommunity] = useState<string[]>([])
  const [savedCommunityTemplates, setSavedCommunityTemplates] = useState<string[]>([])
  const [saveNameDialog, setSaveNameDialog] = useState<{ kind: 'schedule' | 'template'; defaultName: string } | null>(null)
  const [leaveConfirmOpen, setLeaveConfirmOpen] = useState(false)
  const [isDirty, setIsDirty] = useState(false)
  const [isSignInOpen, setIsSignInOpen] = useState(false)
  const [authNotice, setAuthNotice] = useState('')
  const [isCloudLoading, setIsCloudLoading] = useState(false)
  const [hasHydratedCloud, setHasHydratedCloud] = useState(false)
  const physics = useMatterWorld(factoryRef, activeScreen === 'planner', dispenserType)
  const [settings, setSettings] = useState<PlannerSettings>({
    showTimeOnBlock: false,
    allowOverlap: false,
  })
  const isDraggingPhysicsBlock = physics.blocks.some((block) => block.isDragging)
  const isAuthenticated = authMode === 'authenticated' && Boolean(session)

  const preserveGuestDraft = useCallback(() => {
    if (authMode !== 'guest') return
    window.sessionStorage.setItem('tamie-pending-guest-draft', JSON.stringify({ config: plannerConfig, events: scheduledEvents }))
  }, [authMode, plannerConfig, scheduledEvents])

  const openSignIn = useCallback(() => { preserveGuestDraft(); setIsSignInOpen(true) }, [preserveGuestDraft])

  const requireAccount = useCallback((message = 'Sign in to save this to your Tamie account.') => {
    if (isAuthenticated) return true
    setAuthNotice(message)
    openSignIn()
    return false
  }, [isAuthenticated, openSignIn])

  useEffect(() => {
    if (!session) return
    let active = true
    const loadCloudData = async () => {
      setIsCloudLoading(true)
      setHasHydratedCloud(false)
      try {
        const profiles = await supabase.select<ProfileRow>('profiles', session.access_token, `id=eq.${session.user.id}`)
        let currentProfile = profiles[0]
        if (!currentProfile) {
          const googleName = session.user.user_metadata?.full_name ?? session.user.user_metadata?.name ?? session.user.email ?? 'Tamie planner'
          const googleAvatar = session.user.user_metadata?.avatar_url ?? session.user.user_metadata?.picture ?? ''
          const created = await supabase.upsert<ProfileRow>('profiles', session.access_token, {
            id: session.user.id,
            display_name: googleName,
            bio: '',
            preferences: { settings, dispenserType: 'conveyor', avatarUrl: googleAvatar },
            selected_shell: 'conveyor',
          }, 'id')
          currentProfile = created[0]
        }
        const preferenceRows = await supabase.select<UserPreferenceRow>('user_preferences', session.access_token, `user_id=eq.${session.user.id}`)
        let currentPreferences = preferenceRows[0]
        if (!currentPreferences) {
          const createdPreferences = await supabase.upsert<UserPreferenceRow>('user_preferences', session.access_token, {
            user_id: session.user.id,
            show_time_on_block: settings.showTimeOnBlock,
            allow_overlap: settings.allowOverlap,
            default_start_hour: weeklyConfig.startHour,
            default_end_hour: weeklyConfig.endHour,
            default_snap_interval_minutes: 15,
            default_plan_timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
            notification_settings: {},
          }, 'user_id')
          currentPreferences = createdPreferences[0]
        }
        await supabase.upsert<UserShellRow>('user_shells', session.access_token, [
          { user_id: session.user.id, shell_key: 'conveyor', source: 'system' },
          { user_id: session.user.id, shell_key: 'conveyor-belt', source: 'system' },
        ], 'user_id,shell_key')
        const unlocks = await supabase.select<UserShellRow>('user_shells', session.access_token, `select=shell_key&user_id=eq.${session.user.id}`)
        const plans = await supabase.select<PlanRow>('plans', session.access_token, `select=*&owner_id=eq.${session.user.id}&deleted_at=is.null&archived_at=is.null&order=updated_at.desc`)
        const planIds = plans.map((plan) => plan.id)
        const planFilter = planIds.length ? `plan_id=in.(${planIds.join(',')})` : 'plan_id=in.()'
        const [days, items] = planIds.length
          ? await Promise.all([
              supabase.select<PlanDayRow>('plan_days', session.access_token, `select=*&${planFilter}&order=sort_order.asc`),
              supabase.select<PlanItemRow>('plan_items', session.access_token, `select=*&${planFilter}&deleted_at=is.null&order=sort_order.asc`),
            ])
          : [[], []]
        if (!active) return
        if (currentProfile) {
          const preferences = currentProfile.preferences as { settings?: PlannerSettings; dispenserType?: DispenserType; avatarUrl?: string }
          setProfile({ displayName: currentProfile.display_name, email: session.user.email ?? '', bio: currentProfile.bio, avatarUrl: currentProfile.avatar_url ?? preferences.avatarUrl ?? session.user.user_metadata?.avatar_url ?? session.user.user_metadata?.picture ?? '' })
          setSettings({
            showTimeOnBlock: currentPreferences?.show_time_on_block ?? preferences.settings?.showTimeOnBlock ?? false,
            allowOverlap: currentPreferences?.allow_overlap ?? preferences.settings?.allowOverlap ?? false,
          })
          setDispenserType(currentProfile.selected_shell === 'cannon' ? 'conveyor' : currentProfile.selected_shell)
        }
        const savedPlans = plans.map((plan) => toSavedSchedule(
          plan,
          days.filter((day) => day.plan_id === plan.id),
          items.filter((item) => item.plan_id === plan.id),
        ))
        if (savedPlans.some((plan) => !plan)) setAuthNotice('One or more saved plans are invalid and cannot be opened.')
        setSavedSchedules(plans.flatMap((plan, index) => plan.kind !== 'template' && savedPlans[index] ? [savedPlans[index]] : []))
        setTemplates(plans.flatMap((plan, index) => plan.kind === 'template' && savedPlans[index] ? [savedPlans[index]] : []))
        setAlienUnlocked(unlocks.some((unlock) => unlock.shell_key === 'alien'))
      } catch (error) {
        if (active) setAuthNotice(error instanceof Error ? error.message : 'Unable to load your saved Tamie data.')
      } finally { if (active) { setIsCloudLoading(false); setHasHydratedCloud(true) } }
    }
    void loadCloudData()
    return () => { active = false }
  // Load on a completed authentication only; individual saves update local state directly.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session?.access_token])

  useEffect(() => {
    if (!session || !hasHydratedCloud) return
    const timer = window.setTimeout(() => {
      void supabase.upsert<ProfileRow>('profiles', session.access_token, {
        id: session.user.id,
        display_name: profile.displayName,
        bio: profile.bio,
        avatar_url: profile.avatarUrl,
        preferences: {},
        selected_shell: dispenserType,
      }, 'id')
        .then(() => supabase.upsert<UserPreferenceRow>('user_preferences', session.access_token, {
          user_id: session.user.id,
          show_time_on_block: settings.showTimeOnBlock,
          allow_overlap: settings.allowOverlap,
          default_start_hour: plannerConfig.startHour,
          default_end_hour: plannerConfig.endHour,
          default_snap_interval_minutes: 15,
          default_plan_timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
          notification_settings: {},
        }, 'user_id'))
        .catch((error) => setAuthNotice(error instanceof Error ? error.message : 'Unable to save your preferences.'))
    }, 450)
    return () => window.clearTimeout(timer)
  }, [dispenserType, hasHydratedCloud, plannerConfig.endHour, plannerConfig.startHour, profile.avatarUrl, profile.bio, profile.displayName, session, settings])

  useEffect(() => {
    if (!session) return
    const pending = window.sessionStorage.getItem('tamie-pending-guest-draft')
    if (!pending) return
    window.sessionStorage.removeItem('tamie-pending-guest-draft')
    try {
      const draft = JSON.parse(pending) as { config: PlannerViewConfig; events: ScheduledEvent[] }
      if (window.confirm('Save the guest schedule you were working on to this account?')) {
        setPlannerConfig(draft.config); setScheduledEvents(draft.events); setActiveScreen('planner')
        setAuthNotice('Your guest draft is ready. Use Save to add it to your account.')
      }
    } catch { /* Ignore a malformed temporary guest draft. */ }
  }, [session])

  useEffect(
    () => () => {
      manufactureTimersRef.current.forEach((timerId) => window.clearTimeout(timerId))
    },
    [],
  )

  useEffect(() => {
    if (consumeOAuthCallback()) {
      setIsOAuthCallback(true)
    }
  }, [])

  const handleCreateBlock = useCallback(
    (draft: TaskDraft) => {
      setIsDirty(true)
      setMachineActive(true)
      setIsManufacturing(true)
      setManufacturingDraft(draft)

      const conveyorDurationMs = getCssDurationMs(
        factoryRef.current?.querySelector('.conveyor-dispenser') ?? null,
        '--conveyor-run-duration',
        2200,
      )
      const alienDurationMs = getCssDurationMs(
        factoryRef.current?.querySelector('.alien-dispenser') ?? null,
        '--alien-run-duration',
        ALIEN_DISPENSER_RUN_DURATION_MS,
      )
      const conveyorBeltDurationMs = getCssDurationMs(
        factoryRef.current?.querySelector('.conveyor-belt-dispenser') ?? null,
        '--conveyor-belt-block-duration',
        2800,
      )

      const scheduleRect = scheduleGridRef.current?.getBoundingClientRect()
      const preferredWidth =
        plannerConfig.mode === 'itinerary' && plannerConfig.dayLabels.length < 7 && scheduleRect
          ? Math.max(128, Math.min(270, scheduleRect.width / plannerConfig.dayLabels.length - 12))
          : undefined

      const dispenserRunDurationMs = dispenserType === 'conveyor'
        ? conveyorDurationMs
        : dispenserType === 'conveyor-belt'
          ? conveyorBeltDurationMs
        : dispenserType === 'alien'
          ? alienDurationMs
          : 760

      const spawnTimer = window.setTimeout(() => {
        physics.spawnBlock(draft, preferredWidth)
      }, dispenserType === 'conveyor'
        ? Math.round(conveyorDurationMs * CONVEYOR_RELEASE_PROGRESS)
        : dispenserType === 'conveyor-belt' || dispenserType === 'alien'
          ? dispenserRunDurationMs
          : 500)

      const settleTimer = window.setTimeout(() => {
        setMachineActive(false)
        setIsManufacturing(false)
        setManufacturingDraft(null)
      }, dispenserRunDurationMs)

      manufactureTimersRef.current.push(spawnTimer, settleTimer)
    },
    [dispenserType, physics, plannerConfig],
  )

  const handleScheduleBlock = useCallback(
    (block: PhysicsTask, snap: ScheduleSnap) => {
      if (!isValidPlannerSnap(snap, block.durationMinutes, plannerConfig)) {
        return false
      }

      const nextEvent: ScheduledEvent = {
        id: block.id,
        activityName: block.activityName,
        color: block.color,
        durationMinutes: block.durationMinutes,
        durationLabel: block.durationLabel,
        dayIndex: snap.dayIndex,
        hourIndex: snap.hourIndex,
        startMinute: snap.startMinute,
      }

      if (!settings.allowOverlap && scheduledEvents.some((event) => eventsOverlap(nextEvent, event))) {
        return false
      }

      setScheduledEvents((current) => [...current, nextEvent])
      setIsDirty(true)
      return true
    },
    [plannerConfig, scheduledEvents, settings.allowOverlap],
  )

  const handleMoveScheduledEvent = useCallback(
    (eventId: string, snap: ScheduleSnap) => {
      const movingEvent = scheduledEvents.find((event) => event.id === eventId)

      if (!movingEvent) {
        return false
      }

      if (!isValidPlannerSnap(snap, movingEvent.durationMinutes, plannerConfig)) {
        return false
      }

      const movedEvent = {
        ...movingEvent,
        dayIndex: snap.dayIndex,
        hourIndex: snap.hourIndex,
        startMinute: snap.startMinute,
      }

      if (
        !settings.allowOverlap &&
        scheduledEvents.some((event) => event.id !== eventId && eventsOverlap(movedEvent, event))
      ) {
        return false
      }

      setScheduledEvents((current) =>
        current.map((event) => (event.id === eventId ? movedEvent : event)),
      )
      setIsDirty(true)
      return true
    },
    [plannerConfig, scheduledEvents, settings.allowOverlap],
  )

  const handleReturnEventToPhysics = useCallback(
    (event: ScheduledEvent, clientX: number, clientY: number) => {
      const blockId = physics.spawnBlockAtClientPoint(event, clientX, clientY)

      if (!blockId) {
        return
      }

      setScheduledEvents((current) => current.filter((scheduledEvent) => scheduledEvent.id !== event.id))
      setIsDirty(true)
    },
    [physics],
  )

  const handleDeleteScheduledEvent = useCallback((eventId: string) => {
    setScheduledEvents((current) => current.filter((scheduledEvent) => scheduledEvent.id !== eventId))
    setIsDirty(true)
  }, [])

  const handleSaveAsPdf = useCallback(async () => {
    const preview = window.open('', '_blank')

    if (preview) {
      preview.document.write(
        '<!doctype html><title>Tamie Schedule PDF</title><body style="margin:0;display:grid;min-height:100vh;place-items:center;background:#fff0e4;font-family:Arial,sans-serif;color:#3f3c3b"><strong>Preparing your PDF...</strong></body>',
      )
      preview.document.close()
    }

    const [{ default: html2canvas }, { jsPDF }] = await Promise.all([
      import('html2canvas'),
      import('jspdf'),
    ])

    const exportElement = buildScheduleExportElement(scheduledEvents, settings, plannerConfig)

    document.body.appendChild(exportElement)

    try {
      const canvas = await html2canvas(exportElement, {
        backgroundColor: '#fffaf0',
        scale: 2,
        useCORS: true,
      })
      const imageData = canvas.toDataURL('image/png')
      const pdf = new jsPDF({
        orientation: 'landscape',
        unit: 'pt',
        format: 'a4',
      })
      const pageWidth = pdf.internal.pageSize.getWidth()
      const pageHeight = pdf.internal.pageSize.getHeight()
      const imageRatio = canvas.width / canvas.height
      const pageRatio = pageWidth / pageHeight
      const width = imageRatio > pageRatio ? pageWidth : pageHeight * imageRatio
      const height = imageRatio > pageRatio ? pageWidth / imageRatio : pageHeight
      const x = (pageWidth - width) / 2
      const y = (pageHeight - height) / 2

      pdf.addImage(imageData, 'PNG', x, y, width, height)

      const pdfUrl = URL.createObjectURL(pdf.output('blob'))

      if (preview) {
        preview.location.href = pdfUrl
      } else {
        window.alert('Please allow popups for Tamie so the PDF preview can open.')
      }

      window.setTimeout(() => URL.revokeObjectURL(pdfUrl), 60000)
    } finally {
      exportElement.remove()
    }
  }, [plannerConfig, scheduledEvents, settings])

  const handleOpenCalendarModal = useCallback(() => {
    setCalendarStatus(scheduledEvents.length === 0 ? 'Add at least one block before saving.' : '')
    setIsCalendarOpen(true)
  }, [scheduledEvents])

  const handleSaveToCalendarProvider = useCallback(
    async (provider: CalendarProvider) => {
      if (scheduledEvents.length === 0) {
        setCalendarStatus('Add at least one block before saving.')
        return
      }

      try {
        setIsSavingCalendar(true)
        setCalendarStatus(`Connecting to ${provider === 'google' ? 'Google Calendar' : 'Outlook Calendar'}...`)
        const accessToken = await authorizeCalendarProvider(provider)

        setCalendarStatus('Adding your weekly events...')
        await addEventsToCalendar(provider, accessToken, scheduledEvents)
        setCalendarStatus('Done. Your weekly plan was added.')
      } catch (error) {
        setCalendarStatus(error instanceof Error ? error.message : 'Could not save to calendar.')
      } finally {
        setIsSavingCalendar(false)
      }
    },
    [scheduledEvents],
  )

  const updateSettings = useCallback((nextSettings: Partial<PlannerSettings>) => {
    setSettings((current) => ({
      ...current,
      ...nextSettings,
    }))
  }, [])

  const openFreshPlanner = useCallback((config: PlannerViewConfig = weeklyConfig) => {
    physics.clearBlocks()
    setPlannerConfig(config)
    setScheduledEvents([])
    setIsTemplateDraft(false)
    setIsDirty(false)
    setLandingModal(null)
    setActiveScreen('planner')
  }, [physics])

  const leavePlanner = useCallback(() => {
    physics.clearBlocks()
    setMachineActive(false)
    setManufacturingDraft(null)
    setIsManufacturing(false)
    setIsDirty(false)
    setLeaveConfirmOpen(false)
    setActiveScreen('landing')
  }, [physics])

  const requestHome = useCallback(() => {
    if (activeScreen === 'planner' && (isDirty || physics.blocks.length > 0)) {
      setLeaveConfirmOpen(true)
      return
    }
    leavePlanner()
  }, [activeScreen, isDirty, leavePlanner, physics.blocks.length])

  const handleLandingAction = useCallback((action: string) => {
    if (action === 'View Schedules') {
      setActiveScreen('library')
      return
    }
    if (action === 'Community Designs') { setActiveScreen('community'); return }
    if (['Create a Template', 'Settings', 'My Profile'].includes(action) && !requireAccount()) return
    setLandingModal(
      action === 'Shells'
        ? 'shells'
        : action === 'Create a Template'
          ? 'template'
          : action === 'Settings'
              ? 'settings'
              : action === 'My Profile'
                ? 'profile'
        : action === 'Create a New Schedule'
          ? 'schedule'
          : action === 'Create an Itinerary'
            ? 'itinerary'
            : 'event',
    )
    setOneTimeStatus('')
  }, [requireAccount])

  const handleCreateItinerary = useCallback((event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const values = new FormData(event.currentTarget)
    const start = String(values.get('startDate') ?? '')
    const end = String(values.get('endDate') ?? '')
    const startHour = Number(values.get('startHour') ?? 8)
    const endHour = Number(values.get('endHour') ?? 22)
    if (!start || !end || new Date(`${end}T12:00:00`) < new Date(`${start}T12:00:00`)) {
      setItineraryError('Choose an end date on or after the start date.')
      return
    }
    if (!Number.isFinite(startHour) || !Number.isFinite(endHour) || endHour <= startHour) {
      setItineraryError('Your day must end after it starts.')
      return
    }
    setItineraryError('')
    openFreshPlanner(createItineraryConfig(start, end, startHour, endHour))
  }, [openFreshPlanner])

  const handleCreateBlankSchedule = useCallback((event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const values = new FormData(event.currentTarget)
    const startHour = Number(values.get('startHour') ?? 8)
    const endHour = Number(values.get('endHour') ?? 22)
    if (!Number.isInteger(startHour) || !Number.isInteger(endHour) || startHour < 0 || endHour > 24 || endHour <= startHour) {
      setScheduleError('Choose whole hours, with an end time after the start time.')
      return
    }
    setScheduleError('')
    openFreshPlanner(createWeeklyConfig(startHour, endHour))
  }, [openFreshPlanner])

  const handleSaveSnapshot = useCallback(() => {
    if (!requireAccount()) return
    setSaveNameDialog({ kind: isTemplateDraft ? 'template' : 'schedule', defaultName: isTemplateDraft ? 'My new template' : plannerConfig.mode === 'itinerary' ? 'My trip itinerary' : 'My weekly schedule' })
  }, [isTemplateDraft, plannerConfig.mode, requireAccount])

  const completeSaveSnapshot = useCallback(async (rawName: string) => {
    const name = rawName.trim()
    if (!name) return
    const isTemplate = saveNameDialog?.kind === 'template'
    if (!session || !isTemplate && saveNameDialog?.kind !== 'schedule') return
    const snapshot = {
      id: crypto.randomUUID(), name, savedAt: new Date().toISOString(), config: plannerConfig,
      events: structuredClone(scheduledEvents),
    }
    try {
      const saved = await supabase.upsert<PlanRow>('plans', session!.access_token, {
        id: snapshot.id,
        owner_id: session!.user.id,
        kind: planKindForSnapshot(isTemplate, snapshot.config),
        visibility: 'private',
        title: snapshot.name,
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
        start_hour: snapshot.config.startHour,
        end_hour: snapshot.config.endHour,
        snap_interval_minutes: 15,
        allow_overlap: settings.allowOverlap,
        show_time_on_block: settings.showTimeOnBlock,
        metadata: { plannerTitle: snapshot.config.title },
      }, 'id')
      const plan = saved[0]
      await supabase.upsert<PlanDayRow>('plan_days', session!.access_token, buildPlanDaysPayload(plan.id, snapshot.config), 'plan_id,day_index')
      await supabase.upsert<PlanItemRow>('plan_items', session!.access_token, buildPlanItemsPayload(plan.id, snapshot.events), 'plan_id,client_key')
      const cloudSnapshot = { ...snapshot, id: plan.id, savedAt: plan.updated_at }
      if (isTemplate) { setTemplates((current) => [cloudSnapshot, ...current]); setIsTemplateDraft(false) }
      else setSavedSchedules((current) => [cloudSnapshot, ...current])
      setIsDirty(false)
      setSaveNameDialog(null)
    } catch (error) { setAuthNotice(error instanceof Error ? error.message : 'Unable to save your schedule.') }
  }, [plannerConfig, saveNameDialog, scheduledEvents, session, settings.allowOverlap, settings.showTimeOnBlock])

  const handleOpenSaved = useCallback((saved: SavedSchedule) => {
    if (!saved.config || !saved.events || !Array.isArray(saved.config.dayLabels)) return 'This saved document is incomplete and cannot be opened.'
    setPlannerConfig(saved.config)
    setScheduledEvents(structuredClone(saved.events))
    physics.clearBlocks()
    setIsTemplateDraft(false)
    setIsDirty(false)
    setActiveScreen('planner')
    return undefined
  }, [physics])

  const handleStartBlankTemplate = useCallback(() => {
    if (!requireAccount()) return
    physics.clearBlocks()
    setPlannerConfig(weeklyConfig)
    setScheduledEvents([])
    setIsTemplateDraft(true)
    setIsDirty(false)
    setLandingModal(null)
    setActiveScreen('planner')
  }, [physics, requireAccount])

  const handleRenameDocument = useCallback(async (item: SavedSchedule, kind: 'schedule' | 'template', rawName: string) => {
    if (!requireAccount()) return
    const name = rawName.trim()
    if (!name) throw new Error('Give this item a name.')
    try {
      const updated = await supabase.update<PlanRow>('plans', session!.access_token, `id=eq.${item.id}`, { title: name })
      if (updated.length !== 1) throw new Error('This item was not changed. Refresh the library and sign in again if needed.')
      ;(kind === 'template' ? setTemplates : setSavedSchedules)((items) => items.map((entry) => entry.id === item.id ? { ...entry, name: updated[0].title, savedAt: updated[0].updated_at } : entry))
    } catch (error) { throw new Error(error instanceof Error ? error.message : 'Unable to rename this item.') }
  }, [requireAccount, session])

  const handleDeleteDocument = useCallback(async (item: SavedSchedule, kind: 'schedule' | 'template') => {
    if (!requireAccount()) return
    try {
      const deleted = await supabase.remove<PlanRow>('plans', session!.access_token, `id=eq.${item.id}`)
      if (deleted.length !== 1) throw new Error('This item was not deleted. Refresh the library and sign in again if needed.')
      ;(kind === 'template' ? setTemplates : setSavedSchedules)((items) => items.filter((entry) => entry.id !== item.id))
    } catch (error) { throw new Error(error instanceof Error ? error.message : 'Unable to delete this item.') }
  }, [requireAccount, session])

  const handleShareDocument = useCallback(async (item: SavedSchedule, kind: 'schedule' | 'template') => {
    const text = `Check out my Tamie ${kind}: ${item.name} (${item.events.length} blocks).`
    try {
      if (navigator.share) {
        await navigator.share({ title: item.name, text })
      } else {
        await navigator.clipboard.writeText(text)
        window.alert('Share text copied to your clipboard.')
      }
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return
      window.alert('Unable to share this item right now.')
    }
  }, [])

  const getCommunityEvents = useCallback((design: CommunityDesign): ScheduledEvent[] => design.events.map((event, index) => ({ ...event, id: `${design.title}-${index}-${crypto.randomUUID()}` })), [])

  const handleTryCommunityDesign = useCallback((design: CommunityDesign) => {
    physics.clearBlocks()
    setPlannerConfig(weeklyConfig)
    setScheduledEvents(getCommunityEvents(design))
    setIsTemplateDraft(false)
    setIsDirty(true)
    setActiveScreen('planner')
  }, [getCommunityEvents, physics])

  const handleLikeCommunityDesign = useCallback((design: CommunityDesign) => {
    setLikedCommunity((current) => current.includes(design.title) ? current.filter((title) => title !== design.title) : [...current, design.title])
    setCommunityLikes((current) => ({ ...current, [design.title]: current[design.title] + (likedCommunity.includes(design.title) ? -1 : 1) }))
  }, [likedCommunity])

  const handleSaveCommunityTemplate = useCallback(async (design: CommunityDesign) => {
    if (savedCommunityTemplates.includes(design.title)) return
    if (!requireAccount('Sign in to save community designs as templates.')) return
    try {
      const events = getCommunityEvents(design)
      const planId = crypto.randomUUID()
      const created = await supabase.upsert<PlanRow>('plans', session!.access_token, {
        id: planId,
        owner_id: session!.user.id,
        kind: 'template',
        visibility: 'private',
        title: `${design.title} template`,
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
        start_hour: weeklyConfig.startHour,
        end_hour: weeklyConfig.endHour,
        snap_interval_minutes: 15,
        allow_overlap: settings.allowOverlap,
        show_time_on_block: settings.showTimeOnBlock,
        metadata: { plannerTitle: weeklyConfig.title, sourceCommunityDesign: design.title },
      }, 'id')
      const plan = created[0]
      await supabase.upsert<PlanDayRow>('plan_days', session!.access_token, buildPlanDaysPayload(plan.id, weeklyConfig), 'plan_id,day_index')
      await supabase.upsert<PlanItemRow>('plan_items', session!.access_token, buildPlanItemsPayload(plan.id, events), 'plan_id,client_key')
      setTemplates((current) => [{ id: plan.id, name: plan.title, savedAt: plan.updated_at, config: weeklyConfig, events }, ...current])
      setSavedCommunityTemplates((current) => [...current, design.title])
    } catch (error) { setAuthNotice(error instanceof Error ? error.message : 'Unable to save this community template.') }
  }, [getCommunityEvents, requireAccount, savedCommunityTemplates, session, settings.allowOverlap, settings.showTimeOnBlock])

  const handleOneTimeEvent = useCallback(async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const values = new FormData(event.currentTarget)
    const title = String(values.get('title') ?? '').trim()
    const start = new Date(String(values.get('start') ?? ''))
    const end = new Date(String(values.get('end') ?? ''))
    const provider = String(values.get('provider') ?? 'google') as CalendarProvider
    const duration = end.getTime() - start.getTime()
    if (!title) { setOneTimeStatus('Give your event a name.'); return }
    if (!Number.isFinite(duration) || duration <= 0 || duration > 24 * 60 * 60 * 1000 || start.toDateString() !== end.toDateString()) {
      setOneTimeStatus('Choose a same-day time range up to 24 hours.'); return
    }
    try {
      setIsSavingOneTime(true); setOneTimeStatus(`Connecting to ${provider === 'google' ? 'Google' : 'Outlook'}…`)
      const token = await authorizeCalendarProvider(provider)
      await addOneTimeEventToCalendar(provider, token, { title, start, end })
      setOneTimeStatus('Added to your calendar.')
    } catch (error) { setOneTimeStatus(error instanceof Error ? error.message : 'Could not add the event.') }
    finally { setIsSavingOneTime(false) }
  }, [])

  if (isOAuthCallback) {
    return (
      <main className="grid h-screen w-screen place-items-center bg-[#fff0e4] px-4 text-center text-planner-ink">
        <section className="rounded-[14px] border border-[#f2dac8] bg-[#fff5ea] px-6 py-5 shadow-[0_18px_50px_rgba(85,57,39,0.18)]">
          <h1 className="text-xl font-extrabold text-[#3f3c3b]">Finishing calendar sign-in...</h1>
          <p className="mt-2 text-sm font-semibold text-[#6b5b51]">
            You can close this window if it does not close automatically.
          </p>
        </section>
      </main>
    )
  }

  if (authMode === 'loading') {
    return <main className="grid min-h-screen place-items-center bg-[#fff0e4] text-lg font-extrabold text-[#6b5b51]">Loading Tamie…</main>
  }

  if (authMode === 'welcome') {
    return <>
      <AuthWelcome onSignIn={openSignIn} />
      {isSignInOpen ? <SignInDialog onClose={() => setIsSignInOpen(false)} /> : null}
    </>
  }

  if (activeScreen === 'landing') {
    return (
      <>
        <LandingPage
          onAction={handleLandingAction}
          alienUnlocked={alienUnlocked}
          onAlienUnlock={() => {
            if (!requireAccount('Sign in to collect shells and keep them on your profile.')) return false
            setAlienUnlocked(true)
            void supabase.upsert('user_shells', session!.access_token, { user_id: session!.user.id, shell_key: 'alien', source: 'landing_unlock' }, 'user_id,shell_key')
              .catch((error) => { setAlienUnlocked(false); setAuthNotice(error instanceof Error ? error.message : 'Unable to save this unlock.') })
            return true
          }}
        />
        {isAuthenticated ? <button type="button" className="fixed bottom-4 right-4 z-[110] rounded-xl bg-white/90 px-3 py-2 text-sm font-extrabold text-[#5b514b] shadow-md" onClick={() => void signOut()}>Sign out</button> : null}
        {isCloudLoading ? <div className="fixed left-1/2 top-4 z-[110] -translate-x-1/2 rounded-full bg-[#4fc36d] px-4 py-2 text-sm font-extrabold text-white shadow-md">Loading your saved Tamie…</div> : null}
        {landingModal ? (
          <div className="fixed inset-0 z-[120] grid place-items-center bg-[#3f3028]/35 p-4" role="dialog" aria-modal="true" onClick={() => setLandingModal(null)}>
            <section className="w-full max-w-lg rounded-[22px] border border-[#f0d4bd] bg-[#fff8ee] p-6 shadow-[0_24px_64px_rgba(76,49,33,0.25)]" onClick={(event) => event.stopPropagation()}>
              <div className="mb-5 flex items-start justify-between gap-4"><div><h2 className="text-2xl font-extrabold text-[#3f3c3b]">{landingModal === 'shells' ? 'Choose your dispenser' : landingModal === 'schedule' ? 'Create a schedule' : landingModal === 'scheduleTime' ? 'Set your schedule hours' : landingModal === 'template' ? 'Create a template' : landingModal === 'chooseTemplate' ? 'Choose a template' : landingModal === 'itinerary' ? 'Plan a trip' : landingModal === 'profile' ? 'My profile' : landingModal === 'settings' ? 'Settings' : 'Add a one-time event'}</h2><p className="mt-1 text-sm font-semibold text-[#74655b]">{landingModal === 'shells' ? 'Pick the machine that sends your schedule blocks into the workspace.' : landingModal === 'schedule' ? 'Choose a starting point for your next plan.' : landingModal === 'scheduleTime' ? 'Choose the start and end of each day. Schedules longer than 16 hours scroll vertically.' : landingModal === 'template' ? 'Build a reusable plan and name it when you save.' : landingModal === 'chooseTemplate' ? 'Choose a saved template to use as your new schedule.' : landingModal === 'itinerary' ? 'Set the days and rhythm for your trip.' : landingModal === 'profile' ? '' : landingModal === 'settings' ? 'Adjust your planner preferences.' : 'Send one dated event straight to your calendar.'}</p></div><button className="rounded-lg px-2 text-xl text-[#766358] hover:bg-[#f7dfcf]" onClick={() => setLandingModal(null)} aria-label="Close">×</button></div>
              {landingModal === 'shells' ? <div className="grid gap-4 sm:grid-cols-2">
                <button type="button" className={`overflow-hidden rounded-2xl border-2 bg-white p-3 text-center transition hover:-translate-y-0.5 ${dispenserType === 'conveyor' ? 'border-[#ff9b78] shadow-[0_5px_0_#e87860]' : 'border-[#edd8c7]'}`} onClick={() => { setDispenserType('conveyor'); setLandingModal(null) }}><img className="mx-auto h-36 w-full object-contain" src={conveyorShellImage} alt="Overhead conveyor shell" /><strong className="mt-2 block text-[#4a3e38]">Overhead conveyor</strong></button>
                <button type="button" className={`overflow-hidden rounded-2xl border-2 bg-white p-3 text-center transition hover:-translate-y-0.5 ${dispenserType === 'conveyor-belt' ? 'border-[#ffb31b] shadow-[0_5px_0_#d58b00]' : 'border-[#edd8c7]'}`} onClick={() => { setDispenserType('conveyor-belt'); setLandingModal(null) }}><img className="mx-auto h-36 w-full object-contain" src={conveyorBeltShellImage} alt="Conveyor belt shell" /><strong className="mt-2 block text-[#4a3e38]">Conveyor belt</strong></button>
                {alienUnlocked ? <button type="button" className={`overflow-hidden rounded-2xl border-2 bg-white p-3 text-center transition hover:-translate-y-0.5 ${dispenserType === 'alien' ? 'border-[#9cdb6c] shadow-[0_5px_0_#76ae51]' : 'border-[#edd8c7]'}`} onClick={() => { setDispenserType('alien'); setLandingModal(null) }}><img className="mx-auto h-36 w-full object-contain" src={alienShipImage} alt="Alien saucer shell" /><strong className="mt-2 block text-[#4a3e38]">Alien saucer</strong></button> : null}
              </div> : null}
              {landingModal === 'template' ? <div className="grid gap-3 sm:grid-cols-2"><button type="button" className="rounded-2xl border-2 border-[#9271d9] bg-[#f3edff] p-5 text-left shadow-[0_5px_0_#7658bb] transition hover:-translate-y-0.5" onClick={handleStartBlankTemplate}><strong className="block text-lg text-[#4a3e38]">Start from nothing</strong><span className="mt-2 block text-sm font-semibold text-[#6f5b86]">Open a blank weekly canvas, then save it as a reusable template.</span></button><button type="button" className="rounded-2xl border-2 border-[#decdf4] bg-white/70 p-5 text-left transition hover:-translate-y-0.5" onClick={() => { setLandingModal(null); setActiveScreen('library') }}><strong className="block text-lg text-[#4a3e38]">Use a saved schedule</strong><span className="mt-2 block text-sm font-semibold text-[#6f5b86]">Choose a schedule in your library and turn it into a template.</span></button></div> : null}
              {landingModal === 'settings' ? <div className="grid gap-2"><label className="flex items-center justify-between rounded-xl bg-white/70 p-3 text-sm font-bold text-[#5b514b]">Show time on scheduled blocks<input type="checkbox" className="h-4 w-4 accent-[#ff8767]" checked={settings.showTimeOnBlock} onChange={(event) => updateSettings({ showTimeOnBlock: event.target.checked })} /></label><label className="flex items-center justify-between rounded-xl bg-white/70 p-3 text-sm font-bold text-[#5b514b]">Allow overlapping blocks<input type="checkbox" className="h-4 w-4 accent-[#ff8767]" checked={settings.allowOverlap} onChange={(event) => updateSettings({ allowOverlap: event.target.checked })} /></label><label className="rounded-xl bg-white/70 p-3 text-sm font-bold text-[#5b514b]">Default shell<select className="mt-2 w-full rounded-lg border border-[#edd8c7] bg-white p-2" value={dispenserType} onChange={(event) => setDispenserType(event.target.value as DispenserType)}><option value="conveyor">Overhead conveyor</option><option value="conveyor-belt">Conveyor belt</option>{alienUnlocked ? <option value="alien">Alien saucer</option> : null}</select></label></div> : null}
              {landingModal === 'profile' ? <form className="grid gap-3" onSubmit={(event) => { event.preventDefault(); window.localStorage.setItem('tamie-profile', JSON.stringify(profile)); setLandingModal(null) }}><div className="flex items-center gap-3">{profile.avatarUrl ? <img className="h-14 w-14 rounded-full object-cover" src={profile.avatarUrl} alt="Profile" /> : <span className="grid h-14 w-14 place-items-center rounded-full bg-[#dff3df] text-xl font-black text-[#35834b]">{profile.displayName.slice(0, 1).toUpperCase()}</span>}</div><label className="text-sm font-bold text-[#5b514b]">Display name<input className="mt-1 w-full rounded-lg border border-[#edd8c7] bg-white px-3 py-2" value={profile.displayName} onChange={(event) => setProfile((current) => ({ ...current, displayName: event.target.value }))} /></label><label className="text-sm font-bold text-[#5b514b]">Email<input type="email" disabled className="mt-1 w-full cursor-not-allowed rounded-lg border border-[#edd8c7] bg-[#f5eee8] px-3 py-2 text-[#74655b]" value={profile.email} /></label><label className="text-sm font-bold text-[#5b514b]">A little about you<textarea className="mt-1 min-h-20 w-full rounded-lg border border-[#edd8c7] bg-white px-3 py-2" value={profile.bio} onChange={(event) => setProfile((current) => ({ ...current, bio: event.target.value }))} /></label><button className="rounded-xl bg-[#4fc36d] px-4 py-3 font-extrabold text-white shadow-[0_5px_0_#339d50]">Save profile</button></form> : null}
              {landingModal === 'schedule' ? <div className="grid gap-3 sm:grid-cols-3">
                <button className="rounded-2xl border-2 border-[#ff9b78] bg-[#fff0e4] p-4 text-left shadow-[0_5px_0_#e87860] transition hover:-translate-y-0.5" onClick={() => { setScheduleError(''); setLandingModal('scheduleTime') }}><strong className="block text-[#4a3e38]">Start empty</strong><span className="mt-1 block text-xs font-semibold text-[#7c695e]">Build a fresh weekly rhythm.</span></button>
                <button type="button" className="rounded-2xl border-2 border-[#9271d9] bg-[#f3edff] p-4 text-left transition hover:-translate-y-0.5" onClick={() => setLandingModal('chooseTemplate')}><strong className="block text-[#4a3e38]">Start from template</strong><span className="mt-1 block text-xs font-semibold text-[#6f5b86]">Use one of your saved starting points.</span></button>
                <button disabled className="rounded-2xl border border-[#edd8c7] bg-white/60 p-4 text-left opacity-60"><strong className="block text-[#4a3e38]">Import a schedule</strong><span className="mt-1 block text-xs font-semibold text-[#7c695e]">Coming soon</span></button>
              </div> : null}
              {landingModal === 'chooseTemplate' ? <div className="grid max-h-[340px] gap-3 overflow-y-auto pr-1">{templates.length ? templates.map((template) => <button key={template.id} type="button" className="rounded-xl border border-[#decdf4] bg-white p-4 text-left transition hover:bg-[#f8f3ff]" onClick={() => { physics.clearBlocks(); setPlannerConfig(structuredClone(template.config)); setScheduledEvents(structuredClone(template.events)); setIsTemplateDraft(false); setIsDirty(false); setLandingModal(null); setActiveScreen('planner') }}><strong className="block text-[#4a3e38]">{template.name}</strong><span className="mt-1 block text-xs font-semibold text-[#74655b]">{template.events.length} blocks</span></button>) : <p className="rounded-xl bg-white/70 p-4 text-sm font-semibold text-[#74655b]">You have no saved templates yet. Create one from the Templates option first.</p>}</div> : null}
              {landingModal === 'scheduleTime' ? <form className="grid gap-4" onSubmit={handleCreateBlankSchedule}>
                <div className="grid grid-cols-2 gap-3"><label className="text-sm font-bold text-[#5b514b]">Day starts<input required name="startHour" type="number" min="0" max="23" defaultValue="8" className="mt-1 w-full rounded-lg border border-[#edd8c7] bg-white px-3 py-2" /></label><label className="text-sm font-bold text-[#5b514b]">Day ends<input required name="endHour" type="number" min="1" max="24" defaultValue="22" className="mt-1 w-full rounded-lg border border-[#edd8c7] bg-white px-3 py-2" /></label></div>
                {scheduleError ? <p className="rounded-lg bg-[#ffe2d7] px-3 py-2 text-sm font-bold text-[#9a4a39]">{scheduleError}</p> : null}<button className="rounded-xl bg-[#ff7f67] px-4 py-3 font-extrabold text-white shadow-[0_5px_0_#d96250]">Create schedule</button>
              </form> : null}
              {landingModal === 'itinerary' ? <form className="grid gap-4" onSubmit={handleCreateItinerary}>
                <div className="grid grid-cols-2 gap-3"><label className="text-sm font-bold text-[#5b514b]">Start date<input required name="startDate" type="date" className="mt-1 w-full rounded-lg border border-[#edd8c7] bg-white px-3 py-2" /></label><label className="text-sm font-bold text-[#5b514b]">End date<input required name="endDate" type="date" className="mt-1 w-full rounded-lg border border-[#edd8c7] bg-white px-3 py-2" /></label></div>
                <div className="grid grid-cols-2 gap-3"><label className="text-sm font-bold text-[#5b514b]">Day starts<input name="startHour" type="number" min="0" max="23" defaultValue="8" className="mt-1 w-full rounded-lg border border-[#edd8c7] bg-white px-3 py-2" /></label><label className="text-sm font-bold text-[#5b514b]">Day ends<input name="endHour" type="number" min="1" max="24" defaultValue="22" className="mt-1 w-full rounded-lg border border-[#edd8c7] bg-white px-3 py-2" /></label></div>
                {itineraryError ? <p className="rounded-lg bg-[#ffe2d7] px-3 py-2 text-sm font-bold text-[#9a4a39]">{itineraryError}</p> : null}<button className="rounded-xl bg-[#ff7f67] px-4 py-3 font-extrabold text-white shadow-[0_5px_0_#d96250]">Create itinerary</button>
              </form> : null}
              {landingModal === 'event' ? <form className="grid gap-3" onSubmit={handleOneTimeEvent}><label className="text-sm font-bold text-[#5b514b]">Event name<input required name="title" className="mt-1 w-full rounded-lg border border-[#edd8c7] bg-white px-3 py-2" placeholder="e.g., Networking event" /></label><div className="grid gap-3 sm:grid-cols-2"><label className="text-sm font-bold text-[#5b514b]">Starts<input required name="start" type="datetime-local" className="mt-1 w-full rounded-lg border border-[#edd8c7] bg-white px-3 py-2" /></label><label className="text-sm font-bold text-[#5b514b]">Ends<input required name="end" type="datetime-local" className="mt-1 w-full rounded-lg border border-[#edd8c7] bg-white px-3 py-2" /></label></div><fieldset className="flex gap-4 text-sm font-bold text-[#5b514b]"><legend className="mb-1">Add to</legend><label><input defaultChecked name="provider" value="google" type="radio" /> Google Calendar</label><label><input name="provider" value="outlook" type="radio" /> Outlook</label></fieldset><button disabled={isSavingOneTime} className="rounded-xl bg-[#ff7f67] px-4 py-3 font-extrabold text-white shadow-[0_5px_0_#d96250] disabled:opacity-60">{isSavingOneTime ? 'Adding…' : 'Add to calendar'}</button>{oneTimeStatus ? <p className="rounded-lg bg-white px-3 py-2 text-sm font-bold text-[#5b514b]">{oneTimeStatus}</p> : null}</form> : null}
            </section>
          </div>
        ) : null}
        {isSignInOpen ? <SignInDialog onClose={() => setIsSignInOpen(false)} /> : null}
        {authNotice ? <div className="fixed bottom-4 left-1/2 z-[190] -translate-x-1/2 rounded-xl bg-[#4b403a] px-4 py-3 text-sm font-bold text-white shadow-xl"><span>{authNotice}</span><button className="ml-3 text-lg" onClick={() => setAuthNotice('')} aria-label="Dismiss notice">×</button></div> : null}
      </>
    )
  }

  if (activeScreen === 'library' && isSignInOpen) {
    return <><main className="min-h-screen bg-[#fff0e4]" /><SignInDialog onClose={() => setIsSignInOpen(false)} /></>
  }

  if (activeScreen === 'community') {
    const designs = [...communityDesigns].sort((first, second) => communityLikes[second.title] - communityLikes[first.title])
    return <main className="min-h-screen bg-[#fff0e4] p-5 text-[#3f3c3b]"><header className="mx-auto flex max-w-6xl items-center justify-between gap-4"><div><p className="text-sm font-bold text-[#b04f84]">Tamie community</p><h1 className="text-3xl font-extrabold">Community designs</h1><p className="mt-1 text-sm font-semibold text-[#74655b]">Try a design, make it yours, then save it to your schedules.</p></div><button className="rounded-xl bg-white px-4 py-2 font-bold shadow-sm" onClick={requestHome}>Home</button></header><section className="mx-auto mt-8 grid max-w-6xl gap-5 sm:grid-cols-2 lg:grid-cols-3">{designs.map((design) => <article key={design.title} className="overflow-hidden rounded-[20px] border border-[#edd8c7] bg-white shadow-[0_8px_22px_rgba(101,65,43,0.11)]"><div className="flex h-28 gap-2 p-4" style={{ background: `linear-gradient(135deg, ${design.colors[0]}, ${design.colors[1]})` }}>{design.colors.map((color, index) => <span key={color} className="mt-auto block flex-1 rounded-md" style={{ height: `${38 + index * 13}px`, background: color }} />)}</div><div className="p-4"><h2 className="text-xl font-extrabold">{design.title}</h2><p className="mt-1 text-sm font-bold text-[#9a7868]">by {design.creator}</p><p className="mt-3 min-h-10 text-sm font-semibold text-[#74655b]">{design.description}</p><div className="mt-4 flex flex-wrap gap-2"><button type="button" className="rounded-lg bg-[#ff8a70] px-3 py-2 text-sm font-extrabold text-white" onClick={() => handleTryCommunityDesign(design)}>Try out</button><button type="button" className={`rounded-lg px-3 py-2 text-sm font-extrabold ${likedCommunity.includes(design.title) ? 'bg-[#f5ddf0] text-[#8b4775]' : 'bg-[#f7ece5] text-[#75574a]'}`} onClick={() => handleLikeCommunityDesign(design)}>{likedCommunity.includes(design.title) ? '♥' : '♡'} {communityLikes[design.title]}</button><button type="button" className={`grid h-9 w-9 place-items-center rounded-lg text-lg font-extrabold ${savedCommunityTemplates.includes(design.title) ? 'bg-[#f0e4ff] text-[#7658bb]' : 'bg-[#f7ece5] text-[#75574a]'}`} onClick={() => void handleSaveCommunityTemplate(design)} disabled={savedCommunityTemplates.includes(design.title)} aria-label={savedCommunityTemplates.includes(design.title) ? `${design.title} saved as a template` : `Save ${design.title} as a template`}>{savedCommunityTemplates.includes(design.title) ? '★' : '☆'}</button></div></div></article>)}</section></main>
  }

  if (activeScreen === 'library') {
    return <ScheduleLibraryPage schedules={savedSchedules} templates={templates} onHome={requestHome} onOpen={handleOpenSaved} onRename={handleRenameDocument} onDelete={handleDeleteDocument} onShare={handleShareDocument} />
  }

  return (
    <main className="planner-workspace h-[100svh] w-screen overflow-auto bg-[#fcfaf6] text-slate-700 lg:overflow-hidden">
      <div className="planner-canvas flex min-h-full flex-col gap-4 p-3 lg:relative lg:block lg:h-full lg:p-0">
        <div className="planner-schedule-panel min-h-[680px] lg:absolute lg:left-0 lg:top-0 lg:z-20 lg:h-[78%] lg:min-h-0 lg:w-[68.5%]">
          <WeeklySchedule
            events={scheduledEvents}
            config={plannerConfig}
            scheduleGridRef={scheduleGridRef}
            scheduleExportRef={scheduleExportRef}
            trashRef={trashRef}
            settings={settings}
            onMoveEvent={handleMoveScheduledEvent}
            onReturnEventToPhysics={handleReturnEventToPhysics}
            onDeleteEvent={handleDeleteScheduledEvent}
            onTrashProximityChange={setIsTrashOpen}
          />
        </div>
        <div className="planner-toolbar flex lg:absolute lg:z-40 lg:w-[calc(31.1%-24px)]">
          <button
            type="button"
            className="planner-icon-button"
            data-tooltip="Go to home"
            aria-label="Go to home"
            onClick={requestHome}
          >
            <PlannerIcon name="home" />
          </button>
          <button
            type="button"
            className="planner-icon-button"
            data-tooltip={isTemplateDraft ? 'Save template' : 'Save schedule'}
            aria-label={isTemplateDraft ? 'Save template' : 'Save schedule'}
            onClick={handleSaveSnapshot}
          >
            <PlannerIcon name="save" />
          </button>
          <button
            type="button"
            className="planner-icon-button"
            data-tooltip="Settings"
            aria-label="Settings"
            onClick={() => setIsSettingsOpen(true)}
          >
            <img className="h-[18px] w-[18px] object-contain" src={settingsIcon} alt="" aria-hidden="true" />
          </button>
          <button
            type="button"
            className="planner-icon-button"
            data-tooltip="Save as PDF"
            aria-label="Save as PDF"
            onClick={handleSaveAsPdf}
          >
            <img className="h-[17px] w-[17px] object-contain" src={pdfIcon} alt="" aria-hidden="true" />
          </button>
          {!isTemplateDraft ? <button
            type="button"
            className="planner-icon-button"
            data-tooltip="Save to calendar"
            aria-label="Save to calendar"
            onClick={handleOpenCalendarModal}
          >
            <img className="h-[17px] w-[17px] object-contain" src={calendarIcon} alt="" aria-hidden="true" />
          </button> : null}
        </div>
        <div className="planner-builder-panel min-h-[230px] lg:absolute lg:right-3 lg:z-30 lg:h-[29%] lg:min-h-0 lg:w-[calc(31.1%-24px)]">
          <BlockBuilder
            isManufacturing={isManufacturing}
            onCreateBlock={handleCreateBlock}
            maxDurationMinutes={(plannerConfig.endHour - plannerConfig.startHour) * 60}
          />
        </div>
        <div
          className={`planner-factory-panel pointer-events-none min-h-[420px] lg:absolute lg:bottom-0 lg:left-0 lg:h-[68%] lg:min-h-0 lg:w-full ${
            isDraggingPhysicsBlock ? 'planner-factory-panel--dragging lg:z-40' : 'lg:z-10'
          }`}
        >
          <FactoryArea
            factoryRef={factoryRef}
            scheduleGridRef={scheduleGridRef}
            trashRef={trashRef}
            physics={physics}
            machineActive={machineActive}
            dispenserType={dispenserType}
            manufacturingDraft={manufacturingDraft}
            onScheduleBlock={handleScheduleBlock}
            onTrashProximityChange={setIsTrashOpen}
            plannerConfig={plannerConfig}
          />
        </div>
      </div>

      <section className="mobile-orientation-gate" role="status" aria-live="polite">
        <div className="mobile-orientation-gate__phone" aria-hidden="true" />
        <h1>Rotate your device</h1>
        <p>Tamie’s planner is currently available in landscape on phones. Turn your phone sideways to use the full planner and factory.</p>
      </section>

      <div
        ref={trashRef}
        className={`trash-zone fixed bottom-4 left-4 z-[90] h-[72px] w-[72px] ${isTrashOpen ? 'trash-zone-open' : ''}`}
        aria-hidden="true"
      >
        <img className="trash-lid" src={trashCanLidImage} alt="" />
        <img className="trash-can" src={trashCanImage} alt="" />
        <div className="trash-glow" />
      </div>

      {saveNameDialog ? <div className="fixed inset-0 z-[130] grid place-items-center bg-[#3f3028]/35 p-4" role="dialog" aria-modal="true" aria-labelledby="save-name-title"><form className="w-full max-w-sm rounded-[20px] border border-[#f0d4bd] bg-[#fff8ee] p-6 shadow-[0_24px_64px_rgba(76,49,33,.25)]" onSubmit={(event) => { event.preventDefault(); void completeSaveSnapshot(String(new FormData(event.currentTarget).get('name') ?? '')) }}><h2 id="save-name-title" className="text-xl font-extrabold text-[#3f3c3b]">Name your {saveNameDialog.kind}</h2><p className="mt-1 text-sm font-semibold text-[#74655b]">You can rename it later from your library.</p><input autoFocus required name="name" defaultValue={saveNameDialog.defaultName} className="mt-4 w-full rounded-lg border border-[#edd8c7] bg-white px-3 py-2" /><div className="mt-5 flex justify-end gap-2"><button type="button" className="rounded-lg bg-[#f7e5da] px-3 py-2 text-sm font-bold" onClick={() => setSaveNameDialog(null)}>Cancel</button><button className="rounded-lg bg-[#ff8a70] px-3 py-2 text-sm font-extrabold text-white">Save {saveNameDialog.kind}</button></div></form></div> : null}

      {leaveConfirmOpen ? <div className="fixed inset-0 z-[130] grid place-items-center bg-[#3f3028]/35 p-4" role="dialog" aria-modal="true" aria-labelledby="leave-title"><section className="w-full max-w-sm rounded-[20px] border border-[#f0d4bd] bg-[#fff8ee] p-6 shadow-[0_24px_64px_rgba(76,49,33,.25)]"><h2 id="leave-title" className="text-xl font-extrabold text-[#3f3c3b]">You have unsaved changes</h2><p className="mt-2 text-sm font-semibold text-[#74655b]">Save your schedule before going home?</p><div className="mt-5 flex flex-wrap justify-end gap-2"><button type="button" className="rounded-lg bg-[#f7e5da] px-3 py-2 text-sm font-bold" onClick={() => setLeaveConfirmOpen(false)}>Cancel</button><button type="button" className="rounded-lg bg-[#f7e5da] px-3 py-2 text-sm font-bold" onClick={leavePlanner}>Discard</button><button type="button" className="rounded-lg bg-[#ff8a70] px-3 py-2 text-sm font-extrabold text-white" onClick={() => { setLeaveConfirmOpen(false); handleSaveSnapshot() }}>Save</button></div></section></div> : null}

      {isSettingsOpen ? (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-[#3f3028]/25 px-4">
          <section className="w-full max-w-sm rounded-[14px] border border-[#f2dac8] bg-[#fff5ea] p-5 shadow-[0_18px_50px_rgba(85,57,39,0.22)]">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-xl font-extrabold text-[#3f3c3b]">Settings</h2>
              <button
                type="button"
                className="rounded-md px-2 py-1 text-lg font-bold text-[#6b5b51] transition hover:bg-[#f7dfcf]"
                onClick={() => setIsSettingsOpen(false)}
                aria-label="Close settings"
              >
                x
              </button>
            </div>
            <label className="flex items-center gap-3 rounded-md px-2 py-3 text-sm font-bold text-[#5b514b]">
              <input
                type="checkbox"
                className="h-4 w-4 accent-[#ff8767]"
                checked={settings.showTimeOnBlock}
                onChange={(event) => updateSettings({ showTimeOnBlock: event.target.checked })}
              />
              Show time on block
            </label>
            <label className="flex items-center gap-3 rounded-md px-2 py-3 text-sm font-bold text-[#5b514b]">
              <input
                type="checkbox"
                className="h-4 w-4 accent-[#ff8767]"
                checked={settings.allowOverlap}
                onChange={(event) => updateSettings({ allowOverlap: event.target.checked })}
              />
              Allow time overlaying
            </label>
          </section>
        </div>
      ) : null}

      {isCalendarOpen ? (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-[#3f3028]/25 px-4">
          <section className="w-full max-w-md rounded-[14px] border border-[#f2dac8] bg-[#fff5ea] p-6 shadow-[0_18px_50px_rgba(85,57,39,0.22)]">
            <div className="mb-5 flex items-center justify-between">
              <h2 className="text-xl font-extrabold text-[#3f3c3b]">Save to Calendar</h2>
              <button
                type="button"
                className="rounded-md px-2 py-1 text-lg font-bold text-[#6b5b51] transition hover:bg-[#f7dfcf]"
                onClick={() => setIsCalendarOpen(false)}
                aria-label="Close calendar options"
              >
                x
              </button>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <button
                type="button"
                className="flex flex-col items-center gap-3 rounded-xl border border-[#f0d8c5] bg-white/70 p-5 text-sm font-extrabold text-[#4e4640] transition hover:-translate-y-0.5 hover:bg-white disabled:opacity-60"
                disabled={isSavingCalendar}
                onClick={() => handleSaveToCalendarProvider('google')}
              >
                <img className="h-16 w-16 object-contain" src={googleCalendarIcon} alt="" aria-hidden="true" />
                Add to Google Calendar
              </button>
              <button
                type="button"
                className="flex flex-col items-center gap-3 rounded-xl border border-[#f0d8c5] bg-white/70 p-5 text-sm font-extrabold text-[#4e4640] transition hover:-translate-y-0.5 hover:bg-white disabled:opacity-60"
                disabled={isSavingCalendar}
                onClick={() => handleSaveToCalendarProvider('outlook')}
              >
                <img className="h-16 w-16 object-contain" src={outlookCalendarIcon} alt="" aria-hidden="true" />
                Add to Outlook Calendar
              </button>
            </div>

            {calendarStatus ? (
              <p className="mt-4 rounded-md bg-white/60 px-3 py-2 text-sm font-semibold text-[#5b514b]">
                {calendarStatus}
              </p>
            ) : null}
          </section>
        </div>
      ) : null}
      {isSignInOpen ? <SignInDialog onClose={() => setIsSignInOpen(false)} /> : null}
      {authNotice ? <div className="fixed bottom-4 left-1/2 z-[190] -translate-x-1/2 rounded-xl bg-[#4b403a] px-4 py-3 text-sm font-bold text-white shadow-xl"><span>{authNotice}</span><button className="ml-3 text-lg" onClick={() => setAuthNotice('')} aria-label="Dismiss notice">×</button></div> : null}
    </main>
  )
}

export default App

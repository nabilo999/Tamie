import { FormEvent, useCallback, useEffect, useRef, useState } from 'react'
import googleCalendarIcon from './assets/google_cal.png'
import outlookCalendarIcon from './assets/outlook_cal.png'
import calendarIcon from './assets/calandar.png'
import pdfIcon from './assets/pdf.png'
import settingsIcon from './assets/settings.png'
import trashCanImage from './assets/trashcan.png'
import trashCanLidImage from './assets/trashcan_lid.png'
import { BlockBuilder } from './components/BlockBuilder'
import { FactoryArea } from './components/FactoryArea'
import { CONVEYOR_RELEASE_PROGRESS } from './components/ConveyorDispenser'
import { LandingPage } from './components/LandingPage'
import { WeeklySchedule } from './components/WeeklySchedule'
import { useMatterWorld } from './hooks/useMatterWorld'
import {
  DAYS,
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

const getExportOverlapLayouts = (events: ScheduledEvent[], allowOverlap: boolean) => {
  const layouts = new Map<string, ExportEventLayout>()

  if (!allowOverlap) {
    events.forEach((event) => layouts.set(event.id, { column: 0, columns: 1 }))
    return layouts
  }

  DAYS.forEach((_, dayIndex) => {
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

const buildScheduleExportElement = (events: ScheduledEvent[], settings: PlannerSettings) => {
  const width = 1400
  const height = 860
  const leftRail = 76
  const topRail = 58
  const rightPad = 36
  const bottomPad = 44
  const gridLeft = leftRail
  const gridTop = topRail
  const gridWidth = width - leftRail - rightPad
  const gridHeight = height - topRail - bottomPad
  const dayWidth = gridWidth / DAYS.length
  const hourHeight = gridHeight / HOUR_COUNT
  const eventInset = 10
  const layouts = getExportOverlapLayouts(events, settings.allowOverlap)
  const shell = document.createElement('section')

  shell.style.position = 'fixed'
  shell.style.left = '-10000px'
  shell.style.top = '0'
  shell.style.width = `${width}px`
  shell.style.height = `${height}px`
  shell.style.boxSizing = 'border-box'
  shell.style.overflow = 'hidden'
  shell.style.border = '1px solid #f1ddcb'
  shell.style.borderRadius = '10px'
  shell.style.background = '#fffaf0'
  shell.style.color = '#575150'
  shell.style.fontFamily = 'Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'

  DAYS.forEach((day, index) => {
    const label = document.createElement('div')

    label.textContent = day.slice(0, 3).toUpperCase()
    label.style.position = 'absolute'
    label.style.left = `${gridLeft + index * dayWidth}px`
    label.style.top = '22px'
    label.style.width = `${dayWidth}px`
    label.style.textAlign = 'center'
    label.style.fontSize = '15px'
    label.style.fontWeight = '800'
    shell.appendChild(label)
  })

  Array.from({ length: HOUR_COUNT + 1 }, (_, index) => START_HOUR + index).forEach((hour, index) => {
    const y = gridTop + index * hourHeight
    const label = document.createElement('div')
    const line = document.createElement('div')

    label.textContent = formatHour(hour)
    label.style.position = 'absolute'
    label.style.right = `${width - gridLeft + 16}px`
    label.style.top = `${y - 9}px`
    label.style.width = '56px'
    label.style.textAlign = 'right'
    label.style.fontSize = '15px'
    label.style.fontWeight = '800'
    label.style.whiteSpace = 'nowrap'
    shell.appendChild(label)

    line.style.position = 'absolute'
    line.style.left = `${gridLeft}px`
    line.style.top = `${y}px`
    line.style.width = `${gridWidth}px`
    line.style.height = '1px'
    line.style.background = '#efdccc'
    shell.appendChild(line)
  })

  DAYS.forEach((_, index) => {
    const line = document.createElement('div')

    line.style.position = 'absolute'
    line.style.left = `${gridLeft + index * dayWidth}px`
    line.style.top = `${gridTop}px`
    line.style.width = '1px'
    line.style.height = `${gridHeight}px`
    line.style.background = '#efdccc'
    shell.appendChild(line)
  })

  DAYS.forEach((_, dayIndex) => {
    Array.from({ length: SCHEDULE_SNAP_SLOT_COUNT - 1 }, (_, index) => index + 1)
      .filter((slot) => slot % 4 !== 0)
      .forEach((slot) => {
        const tick = document.createElement('div')

        tick.style.position = 'absolute'
        tick.style.left = `${gridLeft + dayIndex * dayWidth + 1}px`
        tick.style.top = `${gridTop + (slot / SCHEDULE_SNAP_SLOT_COUNT) * gridHeight}px`
        tick.style.width = slot % 2 === 0 ? '16px' : '10px'
        tick.style.height = '1px'
        tick.style.background = '#e3cbb7'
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
  rightLine.style.background = '#efdccc'
  shell.appendChild(rightLine)

  events.forEach((event) => {
    const layout = layouts.get(event.id) ?? { column: 0, columns: 1 }
    const columnWidth = (dayWidth - eventInset * 2) / layout.columns
    const eventTop = gridTop + ((event.startMinute - START_HOUR * 60) / TOTAL_SCHEDULE_MINUTES) * gridHeight
    const eventHeight = (event.durationMinutes / TOTAL_SCHEDULE_MINUTES) * gridHeight
    const eventLeft = gridLeft + event.dayIndex * dayWidth + eventInset + columnWidth * layout.column
    const eventWidth = Math.max(44, columnWidth - (layout.columns > 1 ? 4 : 0))
    const block = document.createElement('div')
    const name = document.createElement('div')

    block.style.position = 'absolute'
    block.style.left = `${eventLeft}px`
    block.style.top = `${eventTop}px`
    block.style.width = `${eventWidth}px`
    block.style.height = `${eventHeight}px`
    block.style.boxSizing = 'border-box'
    block.style.display = 'flex'
    block.style.flexDirection = 'column'
    block.style.alignItems = 'center'
    block.style.justifyContent = 'center'
    block.style.overflow = 'hidden'
    block.style.borderRadius = event.durationMinutes <= 15 ? '5px' : event.durationMinutes <= 30 ? '6px' : event.durationMinutes <= 45 ? '8px' : '14px'
    block.style.background = event.color
    block.style.padding = `${eventHeight < 24 ? 2 : eventHeight < 42 ? 4 : 8}px`
    block.style.color = '#ffffff'
    block.style.textAlign = 'center'
    block.style.boxShadow = '0 2px 6px rgba(86, 58, 39, 0.14)'

    name.textContent = event.activityName
    name.style.maxWidth = '100%'
    name.style.fontSize = `${Math.max(8, Math.min(17, eventHeight / (settings.showTimeOnBlock ? 3.4 : 2.3)))}px`
    name.style.fontWeight = '800'
    name.style.lineHeight = '1.12'
    name.style.overflowWrap = 'anywhere'
    name.style.wordBreak = 'break-word'
    block.appendChild(name)

    if (settings.showTimeOnBlock && eventHeight >= 20) {
      const time = document.createElement('div')

      time.textContent = `${formatExportClock(event.startMinute)} - ${formatExportClock(getEventEndMinute(event))}`
      time.style.maxWidth = '100%'
      time.style.marginTop = '3px'
      time.style.fontSize = `${Math.max(8, Math.min(12, eventHeight / 5.2))}px`
      time.style.fontWeight = '700'
      time.style.lineHeight = '1.1'
      time.style.opacity = '0.92'
      time.style.overflowWrap = 'anywhere'
      block.appendChild(time)
    }

    shell.appendChild(block)
  })

  return shell
}

function App() {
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
  const [activeScreen, setActiveScreen] = useState<'landing' | 'planner' | 'library'>('landing')
  const [plannerConfig, setPlannerConfig] = useState<PlannerViewConfig>(weeklyConfig)
  const [savedSchedules, setSavedSchedules] = useState<SavedSchedule[]>([])
  const [landingModal, setLandingModal] = useState<'schedule' | 'itinerary' | 'event' | 'shells' | null>(null)
  const [dispenserType, setDispenserType] = useState<DispenserType>('cannon')
  const [manufacturingDraft, setManufacturingDraft] = useState<TaskDraft | null>(null)
  const [itineraryError, setItineraryError] = useState('')
  const [oneTimeStatus, setOneTimeStatus] = useState('')
  const [isSavingOneTime, setIsSavingOneTime] = useState(false)
  const physics = useMatterWorld(factoryRef, activeScreen === 'planner', dispenserType)
  const [settings, setSettings] = useState<PlannerSettings>({
    showTimeOnBlock: false,
    allowOverlap: false,
  })
  const isDraggingPhysicsBlock = physics.blocks.some((block) => block.isDragging)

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
      setMachineActive(true)
      setIsManufacturing(true)
      setManufacturingDraft(draft)

      const conveyorDurationMs = getCssDurationMs(
        factoryRef.current?.querySelector('.conveyor-dispenser') ?? null,
        '--conveyor-run-duration',
        2200,
      )

      const scheduleRect = scheduleGridRef.current?.getBoundingClientRect()
      const preferredWidth =
        plannerConfig.mode === 'itinerary' && plannerConfig.dayLabels.length < 7 && scheduleRect
          ? Math.max(128, Math.min(270, scheduleRect.width / plannerConfig.dayLabels.length - 12))
          : undefined

      const spawnTimer = window.setTimeout(() => {
        physics.spawnBlock(draft, preferredWidth)
      }, dispenserType === 'conveyor' ? Math.round(conveyorDurationMs * CONVEYOR_RELEASE_PROGRESS) : 500)

      const settleTimer = window.setTimeout(() => {
        setMachineActive(false)
        setIsManufacturing(false)
        setManufacturingDraft(null)
      }, dispenserType === 'conveyor' ? conveyorDurationMs : 760)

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
    },
    [physics],
  )

  const handleDeleteScheduledEvent = useCallback((eventId: string) => {
    setScheduledEvents((current) => current.filter((scheduledEvent) => scheduledEvent.id !== eventId))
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

    const exportElement = buildScheduleExportElement(scheduledEvents, settings)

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
  }, [scheduledEvents, settings])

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
    setPlannerConfig(config)
    setScheduledEvents([])
    setLandingModal(null)
    setActiveScreen('planner')
  }, [])

  const handleLandingAction = useCallback((action: string) => {
    if (action === 'View Schedules') {
      setActiveScreen('library')
      return
    }
    setLandingModal(
      action === 'Shells'
        ? 'shells'
        : action === 'Create a New Schedule'
          ? 'schedule'
          : action === 'Create an Itinerary'
            ? 'itinerary'
            : 'event',
    )
    setOneTimeStatus('')
  }, [])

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

  const handleSaveSnapshot = useCallback(() => {
    const defaultName = plannerConfig.mode === 'itinerary' ? 'My trip itinerary' : 'My weekly schedule'
    const name = window.prompt('Name this schedule', defaultName)?.trim()
    if (!name) return
    setSavedSchedules((current) => [{
      id: crypto.randomUUID(), name, savedAt: new Date().toISOString(), config: plannerConfig,
      events: structuredClone(scheduledEvents),
    }, ...current])
  }, [plannerConfig, scheduledEvents])

  const handleOpenSaved = useCallback((saved: SavedSchedule) => {
    setPlannerConfig(saved.config)
    setScheduledEvents(structuredClone(saved.events))
    setActiveScreen('planner')
  }, [])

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

  if (activeScreen === 'landing') {
    return (
      <>
        <LandingPage onAction={handleLandingAction} />
        {landingModal ? (
          <div className="fixed inset-0 z-[120] grid place-items-center bg-[#3f3028]/35 p-4" role="dialog" aria-modal="true" onClick={() => setLandingModal(null)}>
            <section className="w-full max-w-lg rounded-[22px] border border-[#f0d4bd] bg-[#fff8ee] p-6 shadow-[0_24px_64px_rgba(76,49,33,0.25)]" onClick={(event) => event.stopPropagation()}>
              <div className="mb-5 flex items-start justify-between gap-4"><div><h2 className="text-2xl font-extrabold text-[#3f3c3b]">{landingModal === 'shells' ? 'Choose your dispenser' : landingModal === 'schedule' ? 'Create a schedule' : landingModal === 'itinerary' ? 'Plan a trip' : 'Add a one-time event'}</h2><p className="mt-1 text-sm font-semibold text-[#74655b]">{landingModal === 'shells' ? 'Pick the machine that sends your schedule blocks into the workspace.' : landingModal === 'schedule' ? 'Choose a starting point for your next plan.' : landingModal === 'itinerary' ? 'Set the days and rhythm for your trip.' : 'Send one dated event straight to your calendar.'}</p></div><button className="rounded-lg px-2 text-xl text-[#766358] hover:bg-[#f7dfcf]" onClick={() => setLandingModal(null)} aria-label="Close">×</button></div>
              {landingModal === 'shells' ? <div className="grid gap-3 sm:grid-cols-2">
                <button type="button" className={`rounded-2xl border-2 p-4 text-left transition hover:-translate-y-0.5 ${dispenserType === 'cannon' ? 'border-[#ff9b78] bg-[#fff0e4] shadow-[0_5px_0_#e87860]' : 'border-[#edd8c7] bg-white/70'}`} onClick={() => { setDispenserType('cannon'); setLandingModal(null) }}><span className="mb-3 grid h-20 place-items-center rounded-xl bg-[#ffad91] text-4xl">◖</span><strong className="block text-[#4a3e38]">Cannon</strong><span className="mt-1 block text-xs font-semibold text-[#7c695e]">The original quick-launch dispenser.</span></button>
                <button type="button" className={`rounded-2xl border-2 p-4 text-left transition hover:-translate-y-0.5 ${dispenserType === 'conveyor' ? 'border-[#ff9b78] bg-[#fff0e4] shadow-[0_5px_0_#e87860]' : 'border-[#edd8c7] bg-white/70'}`} onClick={() => { setDispenserType('conveyor'); setLandingModal(null) }}><span className="mb-3 grid h-20 place-items-center rounded-xl bg-[#f0e1cf] text-4xl">⌒</span><strong className="block text-[#4a3e38]">Overhead conveyor</strong><span className="mt-1 block text-xs font-semibold text-[#7c695e]">Carries each block around the loop before release.</span></button>
              </div> : null}
              {landingModal === 'schedule' ? <div className="grid gap-3 sm:grid-cols-3">
                <button className="rounded-2xl border-2 border-[#ff9b78] bg-[#fff0e4] p-4 text-left shadow-[0_5px_0_#e87860] transition hover:-translate-y-0.5" onClick={() => openFreshPlanner()}><strong className="block text-[#4a3e38]">Start empty</strong><span className="mt-1 block text-xs font-semibold text-[#7c695e]">Build a fresh weekly rhythm.</span></button>
                {['Start from template', 'Import a schedule'].map((label) => <button key={label} disabled className="rounded-2xl border border-[#edd8c7] bg-white/60 p-4 text-left opacity-60"><strong className="block text-[#4a3e38]">{label}</strong><span className="mt-1 block text-xs font-semibold text-[#7c695e]">Coming soon</span></button>)}
              </div> : null}
              {landingModal === 'itinerary' ? <form className="grid gap-4" onSubmit={handleCreateItinerary}>
                <div className="grid grid-cols-2 gap-3"><label className="text-sm font-bold text-[#5b514b]">Start date<input required name="startDate" type="date" className="mt-1 w-full rounded-lg border border-[#edd8c7] bg-white px-3 py-2" /></label><label className="text-sm font-bold text-[#5b514b]">End date<input required name="endDate" type="date" className="mt-1 w-full rounded-lg border border-[#edd8c7] bg-white px-3 py-2" /></label></div>
                <div className="grid grid-cols-2 gap-3"><label className="text-sm font-bold text-[#5b514b]">Day starts<input name="startHour" type="number" min="0" max="23" defaultValue="8" className="mt-1 w-full rounded-lg border border-[#edd8c7] bg-white px-3 py-2" /></label><label className="text-sm font-bold text-[#5b514b]">Day ends<input name="endHour" type="number" min="1" max="24" defaultValue="22" className="mt-1 w-full rounded-lg border border-[#edd8c7] bg-white px-3 py-2" /></label></div>
                {itineraryError ? <p className="rounded-lg bg-[#ffe2d7] px-3 py-2 text-sm font-bold text-[#9a4a39]">{itineraryError}</p> : null}<button className="rounded-xl bg-[#ff7f67] px-4 py-3 font-extrabold text-white shadow-[0_5px_0_#d96250]">Create itinerary</button>
              </form> : null}
              {landingModal === 'event' ? <form className="grid gap-3" onSubmit={handleOneTimeEvent}><label className="text-sm font-bold text-[#5b514b]">Event name<input required name="title" className="mt-1 w-full rounded-lg border border-[#edd8c7] bg-white px-3 py-2" placeholder="e.g., Networking event" /></label><div className="grid gap-3 sm:grid-cols-2"><label className="text-sm font-bold text-[#5b514b]">Starts<input required name="start" type="datetime-local" className="mt-1 w-full rounded-lg border border-[#edd8c7] bg-white px-3 py-2" /></label><label className="text-sm font-bold text-[#5b514b]">Ends<input required name="end" type="datetime-local" className="mt-1 w-full rounded-lg border border-[#edd8c7] bg-white px-3 py-2" /></label></div><fieldset className="flex gap-4 text-sm font-bold text-[#5b514b]"><legend className="mb-1">Add to</legend><label><input defaultChecked name="provider" value="google" type="radio" /> Google Calendar</label><label><input name="provider" value="outlook" type="radio" /> Outlook</label></fieldset><button disabled={isSavingOneTime} className="rounded-xl bg-[#ff7f67] px-4 py-3 font-extrabold text-white shadow-[0_5px_0_#d96250] disabled:opacity-60">{isSavingOneTime ? 'Adding…' : 'Add to calendar'}</button>{oneTimeStatus ? <p className="rounded-lg bg-white px-3 py-2 text-sm font-bold text-[#5b514b]">{oneTimeStatus}</p> : null}</form> : null}
            </section>
          </div>
        ) : null}
      </>
    )
  }

  if (activeScreen === 'library') return <main className="min-h-screen bg-[#fff0e4] p-5 text-[#3f3c3b]"><header className="mx-auto flex max-w-5xl items-center justify-between"><div><p className="text-sm font-bold text-[#a66b55]">Tamie library</p><h1 className="text-3xl font-extrabold">My Schedules</h1></div><button className="rounded-xl bg-white px-4 py-2 font-bold shadow-sm" onClick={() => setActiveScreen('landing')}>Home</button></header><section className="mx-auto mt-8 grid max-w-5xl gap-4 sm:grid-cols-2 lg:grid-cols-3">{savedSchedules.length ? savedSchedules.map((saved) => <article key={saved.id} className="rounded-[20px] border border-[#f0d8c5] bg-[#fffaf0] p-5 shadow-[0_8px_22px_rgba(101,65,43,0.11)]"><p className="text-xs font-extrabold uppercase tracking-wide text-[#a66b55]">{saved.config.mode === 'itinerary' ? 'Itinerary' : 'Weekly plan'}</p><h2 className="mt-1 text-xl font-extrabold">{saved.name}</h2><p className="mt-1 text-sm font-semibold text-[#75645a]">Saved {new Date(saved.savedAt).toLocaleDateString()}</p><div className="mt-5 flex gap-2"><button className="rounded-lg bg-[#ff8a70] px-3 py-2 text-sm font-extrabold text-white" onClick={() => handleOpenSaved(saved)}>Open</button><button className="rounded-lg bg-[#f8dfd0] px-3 py-2 text-sm font-extrabold" onClick={() => { const name = window.prompt('Rename schedule', saved.name)?.trim(); if (name) setSavedSchedules((items) => items.map((item) => item.id === saved.id ? { ...item, name } : item)) }}>Rename</button><button className="rounded-lg px-2 text-sm font-bold text-[#a34c43]" onClick={() => setSavedSchedules((items) => items.filter((item) => item.id !== saved.id))}>Delete</button></div></article>) : <div className="rounded-[20px] border border-dashed border-[#e6c8b3] bg-[#fffaf0]/70 p-8 text-center font-semibold text-[#766358] sm:col-span-2 lg:col-span-3">Your saved schedules will appear here. Build a plan, then use “Save to My Schedules.”</div>}</section></main>

  return (
    <main className="h-screen w-screen overflow-auto bg-[#fcfaf6] text-slate-700 lg:overflow-hidden">
      <div className="flex min-h-full flex-col gap-4 p-3 lg:relative lg:block lg:h-full lg:p-0">
        <div className="min-h-[680px] lg:absolute lg:left-0 lg:top-0 lg:z-20 lg:h-[78%] lg:min-h-0 lg:w-[68.5%]">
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
            onClick={() => setActiveScreen('landing')}
          >
            <PlannerIcon name="home" />
          </button>
          <button
            type="button"
            className="planner-icon-button"
            data-tooltip="Save schedule"
            aria-label="Save schedule"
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
          <button
            type="button"
            className="planner-icon-button"
            data-tooltip="Save to calendar"
            aria-label="Save to calendar"
            onClick={handleOpenCalendarModal}
          >
            <img className="h-[17px] w-[17px] object-contain" src={calendarIcon} alt="" aria-hidden="true" />
          </button>
        </div>
        <div className="planner-builder-panel min-h-[230px] lg:absolute lg:right-3 lg:z-30 lg:h-[29%] lg:min-h-0 lg:w-[calc(31.1%-24px)]">
          <BlockBuilder
            isManufacturing={isManufacturing}
            onCreateBlock={handleCreateBlock}
            maxDurationMinutes={(plannerConfig.endHour - plannerConfig.startHour) * 60}
          />
        </div>
        <div
          className={`pointer-events-none min-h-[420px] lg:absolute lg:bottom-0 lg:left-0 lg:h-[68%] lg:min-h-0 lg:w-full ${
            isDraggingPhysicsBlock ? 'lg:z-40' : 'lg:z-10'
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

      <div
        ref={trashRef}
        className={`trash-zone fixed bottom-4 left-4 z-[90] h-[72px] w-[72px] ${isTrashOpen ? 'trash-zone-open' : ''}`}
        aria-hidden="true"
      >
        <img className="trash-lid" src={trashCanLidImage} alt="" />
        <img className="trash-can" src={trashCanImage} alt="" />
        <div className="trash-glow" />
      </div>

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
    </main>
  )
}

export default App

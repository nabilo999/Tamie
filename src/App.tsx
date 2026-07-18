import { useCallback, useEffect, useRef, useState } from 'react'
import calendarIcon from './assets/calandar.png'
import googleCalendarIcon from './assets/google_cal.png'
import outlookCalendarIcon from './assets/outlook_cal.png'
import pdfIcon from './assets/pdf.png'
import settingsIcon from './assets/settings.png'
import trashCanImage from './assets/trashcan.png'
import trashCanLidImage from './assets/trashcan_lid.png'
import { BlockBuilder } from './components/BlockBuilder'
import { FactoryArea } from './components/FactoryArea'
import { LandingPage } from './components/LandingPage'
import { WeeklySchedule } from './components/WeeklySchedule'
import { useMatterWorld } from './hooks/useMatterWorld'
import {
  DAYS,
  formatHour,
  HOUR_COUNT,
  PlannerSettings,
  PhysicsTask,
  ScheduledEvent,
  ScheduleSnap,
  SCHEDULE_SNAP_SLOT_COUNT,
  START_HOUR,
  TaskDraft,
  TOTAL_SCHEDULE_MINUTES,
} from './types/planner'
import {
  addEventsToCalendar,
  authorizeCalendarProvider,
  CalendarProvider,
  consumeOAuthCallback,
} from './utils/calendarIntegrations'

const eventsOverlap = (first: ScheduledEvent, second: ScheduledEvent) => {
  if (first.dayIndex !== second.dayIndex) {
    return false
  }

  return (
    first.startMinute < second.startMinute + second.durationMinutes &&
    second.startMinute < first.startMinute + first.durationMinutes
  )
}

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
  const [activeScreen, setActiveScreen] = useState<'landing' | 'planner'>('landing')
  const physics = useMatterWorld(factoryRef, activeScreen === 'planner')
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

      const spawnTimer = window.setTimeout(() => {
        physics.spawnBlock(draft)
      }, 500)

      const settleTimer = window.setTimeout(() => {
        setMachineActive(false)
        setIsManufacturing(false)
      }, 760)

      manufactureTimersRef.current.push(spawnTimer, settleTimer)
    },
    [physics],
  )

  const handleScheduleBlock = useCallback(
    (block: PhysicsTask, snap: ScheduleSnap) => {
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
    [scheduledEvents, settings.allowOverlap],
  )

  const handleMoveScheduledEvent = useCallback(
    (eventId: string, snap: ScheduleSnap) => {
      const movingEvent = scheduledEvents.find((event) => event.id === eventId)

      if (!movingEvent) {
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
    [scheduledEvents, settings.allowOverlap],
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
    return <LandingPage onCreateSchedule={() => setActiveScreen('planner')} />
  }

  return (
    <main className="h-screen w-screen overflow-auto bg-[#fff0e4] text-planner-ink lg:overflow-hidden">
      <div className="flex min-h-full flex-col gap-4 p-3 lg:relative lg:block lg:h-full lg:p-0">
        <div className="min-h-[680px] lg:absolute lg:left-0 lg:top-0 lg:z-20 lg:h-[78%] lg:min-h-0 lg:w-[68.5%]">
          <WeeklySchedule
            events={scheduledEvents}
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
        <div className="flex gap-1 lg:absolute lg:right-0 lg:top-0 lg:z-40 lg:h-10 lg:w-[31.1%]">
          <button
            type="button"
            className="flex flex-1 items-center justify-center gap-2 bg-white/80 px-3 text-sm font-semibold text-[#3f3c3b] shadow-sm transition hover:bg-white"
            onClick={() => setActiveScreen('landing')}
          >
            Home
          </button>
          <button
            type="button"
            className="flex flex-1 items-center justify-center gap-2 bg-white/80 px-3 text-sm font-semibold text-[#3f3c3b] shadow-sm transition hover:bg-white"
            onClick={() => setIsSettingsOpen(true)}
          >
            <img className="h-5 w-5 object-contain" src={settingsIcon} alt="" aria-hidden="true" />
            Settings
          </button>
          <button
            type="button"
            className="flex flex-1 items-center justify-center gap-2 bg-white/80 px-3 text-sm font-semibold text-[#3f3c3b] shadow-sm transition hover:bg-white"
            onClick={handleSaveAsPdf}
          >
            <img className="h-4 w-4 object-contain" src={pdfIcon} alt="" aria-hidden="true" />
            Save as PDF
          </button>
          <button
            type="button"
            className="flex flex-1 items-center justify-center gap-2 bg-white/80 px-3 text-sm font-semibold text-[#3f3c3b] shadow-sm transition hover:bg-white"
            onClick={handleOpenCalendarModal}
          >
            <img className="h-4 w-4 object-contain" src={calendarIcon} alt="" aria-hidden="true" />
            Save to Calendar
          </button>
        </div>
        <div className="min-h-[250px] lg:absolute lg:right-0 lg:top-10 lg:z-30 lg:h-[32%] lg:min-h-0 lg:w-[31.1%]">
          <BlockBuilder isManufacturing={isManufacturing} onCreateBlock={handleCreateBlock} />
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
            onScheduleBlock={handleScheduleBlock}
            onTrashProximityChange={setIsTrashOpen}
          />
        </div>
      </div>

      <div
        ref={trashRef}
        className={`trash-zone fixed bottom-5 left-5 z-[90] h-24 w-24 ${isTrashOpen ? 'trash-zone-open' : ''}`}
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

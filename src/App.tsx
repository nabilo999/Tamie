import { useCallback, useEffect, useRef, useState } from 'react'
import { BlockBuilder } from './components/BlockBuilder'
import { FactoryArea } from './components/FactoryArea'
import { WeeklySchedule } from './components/WeeklySchedule'
import { useMatterWorld } from './hooks/useMatterWorld'
import {
  DAYS,
  PlannerSettings,
  PhysicsTask,
  ScheduledEvent,
  ScheduleSnap,
  TaskDraft,
} from './types/planner'

const nextMonday = () => {
  const date = new Date()
  const day = date.getDay()
  const daysUntilNextMonday = ((8 - day) % 7) || 7

  date.setDate(date.getDate() + daysUntilNextMonday)
  date.setHours(0, 0, 0, 0)

  return date
}

const formatIcsDate = (date: Date) => {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  const hours = String(date.getHours()).padStart(2, '0')
  const minutes = String(date.getMinutes()).padStart(2, '0')
  const seconds = String(date.getSeconds()).padStart(2, '0')

  return `${year}${month}${day}T${hours}${minutes}${seconds}`
}

const escapeIcsText = (value: string) =>
  value.replace(/\\/g, '\\\\').replace(/,/g, '\\,').replace(/;/g, '\\;').replace(/\n/g, '\\n')

const getEventStartDate = (weekStart: Date, event: ScheduledEvent) => {
  const date = new Date(weekStart)
  date.setDate(weekStart.getDate() + event.dayIndex)
  date.setHours(Math.floor(event.startMinute / 60), event.startMinute % 60, 0, 0)

  return date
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

function App() {
  const scheduleGridRef = useRef<HTMLDivElement | null>(null)
  const scheduleExportRef = useRef<HTMLElement | null>(null)
  const factoryRef = useRef<HTMLDivElement | null>(null)
  const manufactureTimersRef = useRef<number[]>([])
  const physics = useMatterWorld(factoryRef)

  const [scheduledEvents, setScheduledEvents] = useState<ScheduledEvent[]>([])
  const [machineActive, setMachineActive] = useState(false)
  const [isManufacturing, setIsManufacturing] = useState(false)
  const [isSettingsOpen, setIsSettingsOpen] = useState(false)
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

  const handleSaveAsPdf = useCallback(async () => {
    if (!scheduleExportRef.current) {
      return
    }

    const [{ default: html2canvas }, { jsPDF }] = await Promise.all([
      import('html2canvas'),
      import('jspdf'),
    ])
    const canvas = await html2canvas(scheduleExportRef.current, {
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
    pdf.save('tamie-weekly-schedule.pdf')
  }, [])

  const handleSaveToCalendar = useCallback(() => {
    if (scheduledEvents.length === 0) {
      window.alert('Add at least one block to the schedule before saving to calendar.')
      return
    }

    const weekStart = nextMonday()
    const now = new Date()
    const lines = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//Tamie//Weekly Planner//EN',
      'CALSCALE:GREGORIAN',
      'METHOD:PUBLISH',
    ]

    scheduledEvents.forEach((event) => {
      const startDate = getEventStartDate(weekStart, event)
      const endDate = new Date(startDate.getTime() + event.durationMinutes * 60 * 1000)

      lines.push(
        'BEGIN:VEVENT',
        `UID:${event.id}@tamie.local`,
        `DTSTAMP:${formatIcsDate(now)}`,
        `DTSTART:${formatIcsDate(startDate)}`,
        `DTEND:${formatIcsDate(endDate)}`,
        `RRULE:FREQ=WEEKLY`,
        `SUMMARY:${escapeIcsText(event.activityName)}`,
        `DESCRIPTION:${escapeIcsText(`Created in Tamie. Scheduled on ${DAYS[event.dayIndex]}.`)}`,
        'END:VEVENT',
      )
    })

    lines.push('END:VCALENDAR')

    const blob = new Blob([lines.join('\r\n')], {
      type: 'text/calendar;charset=utf-8',
    })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')

    link.href = url
    link.download = 'tamie-weekly-plan.ics'
    link.click()
    URL.revokeObjectURL(url)
  }, [scheduledEvents])

  const updateSettings = useCallback((nextSettings: Partial<PlannerSettings>) => {
    setSettings((current) => ({
      ...current,
      ...nextSettings,
    }))
  }, [])

  return (
    <main className="h-screen w-screen overflow-auto bg-[#fff0e4] text-planner-ink lg:overflow-hidden">
      <div className="flex min-h-full flex-col gap-4 p-3 lg:relative lg:block lg:h-full lg:p-0">
        <div className="min-h-[680px] lg:absolute lg:left-0 lg:top-0 lg:z-20 lg:h-[78%] lg:min-h-0 lg:w-[68.5%]">
          <WeeklySchedule
            events={scheduledEvents}
            scheduleGridRef={scheduleGridRef}
            scheduleExportRef={scheduleExportRef}
            settings={settings}
            onMoveEvent={handleMoveScheduledEvent}
            onReturnEventToPhysics={handleReturnEventToPhysics}
          />
        </div>
        <div className="flex gap-1 lg:absolute lg:right-0 lg:top-0 lg:z-40 lg:h-10 lg:w-[31.1%]">
          <button
            type="button"
            className="flex flex-1 items-center justify-center gap-2 bg-white/80 px-3 text-sm font-semibold text-[#3f3c3b] shadow-sm transition hover:bg-white"
            onClick={() => setIsSettingsOpen(true)}
          >
            <span className="text-xs font-black" aria-hidden="true">SET</span>
            Settings
          </button>
          <button
            type="button"
            className="flex flex-1 items-center justify-center gap-2 bg-white/80 px-3 text-sm font-semibold text-[#3f3c3b] shadow-sm transition hover:bg-white"
            onClick={handleSaveAsPdf}
          >
            <span className="text-sm" aria-hidden="true">PDF</span>
            Save as PDF
          </button>
          <button
            type="button"
            className="flex flex-1 items-center justify-center gap-2 bg-white/80 px-3 text-sm font-semibold text-[#3f3c3b] shadow-sm transition hover:bg-white"
            onClick={handleSaveToCalendar}
          >
            <span className="text-xs font-black" aria-hidden="true">CAL</span>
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
            physics={physics}
            machineActive={machineActive}
            onScheduleBlock={handleScheduleBlock}
          />
        </div>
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
    </main>
  )
}

export default App

import {
  CSSProperties,
  PointerEvent,
  RefObject,
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react'
import {
  DAYS,
  formatHour,
  HOUR_COUNT,
  ScheduledEvent,
  ScheduleSnap,
  START_HOUR,
  TOTAL_SCHEDULE_MINUTES,
  ViewportRect,
} from '../types/planner'

type WeeklyScheduleProps = {
  events: ScheduledEvent[]
  scheduleGridRef: RefObject<HTMLDivElement | null>
  onMoveEvent: (eventId: string, snap: ScheduleSnap) => void
  onReturnEventToPhysics: (event: ScheduledEvent, clientX: number, clientY: number) => void
}

type ScheduledDragMode = 'dragging' | 'snapping'

type ScheduledDragState = ViewportRect & {
  event: ScheduledEvent
  mode: ScheduledDragMode
  offsetX: number
  offsetY: number
}

const hourSlots = Array.from({ length: HOUR_COUNT + 1 }, (_, index) => START_HOUR + index)
const dayLabels = DAYS.map((day) => day.slice(0, 3).toUpperCase())
const EVENT_INSET = 6

const clamp = (value: number, min: number, max: number) =>
  Math.min(Math.max(value, min), max)

const getScheduleSnap = (
  scheduleGrid: HTMLDivElement | null,
  clientX: number,
  clientY: number,
  durationMinutes: number,
): ScheduleSnap | null => {
  if (!scheduleGrid) {
    return null
  }

  const rect = scheduleGrid.getBoundingClientRect()

  if (
    clientX < rect.left ||
    clientX > rect.right ||
    clientY < rect.top ||
    clientY > rect.bottom
  ) {
    return null
  }

  const dayWidth = rect.width / DAYS.length
  const hourHeight = rect.height / HOUR_COUNT
  const dayIndex = clamp(Math.floor((clientX - rect.left) / dayWidth), 0, DAYS.length - 1)
  const maxStartHourIndex = Math.max(0, HOUR_COUNT - Math.ceil(durationMinutes / 60))
  const hourIndex = clamp(Math.floor((clientY - rect.top) / hourHeight), 0, maxStartHourIndex)
  const startMinute = START_HOUR * 60 + hourIndex * 60
  const durationHeight = (durationMinutes / TOTAL_SCHEDULE_MINUTES) * rect.height

  return {
    dayIndex,
    hourIndex,
    startMinute,
    targetRect: {
      left: rect.left + dayIndex * dayWidth,
      top: rect.top + hourIndex * hourHeight,
      width: dayWidth,
      height: durationHeight,
    },
  }
}

const getEventStyle = (event: ScheduledEvent): CSSProperties => {
  const topPercent = ((event.startMinute - START_HOUR * 60) / TOTAL_SCHEDULE_MINUTES) * 100
  const heightPercent = (event.durationMinutes / TOTAL_SCHEDULE_MINUTES) * 100

  return {
    left: `calc(${event.dayIndex} * 100% / ${DAYS.length} + ${EVENT_INSET}px)`,
    top: `calc(${topPercent}% + 5px)`,
    width: `calc(100% / ${DAYS.length} - ${EVENT_INSET * 2}px)`,
    height: `calc(${heightPercent}% - 10px)`,
    minHeight: '26px',
    backgroundColor: event.color,
  }
}

const getSnapVisualRect = (snap: ScheduleSnap): ViewportRect => ({
  left: snap.targetRect.left + EVENT_INSET,
  top: snap.targetRect.top + 5,
  width: Math.max(48, snap.targetRect.width - EVENT_INSET * 2),
  height: Math.max(26, snap.targetRect.height - 10),
})

export function WeeklySchedule({
  events,
  scheduleGridRef,
  onMoveEvent,
  onReturnEventToPhysics,
}: WeeklyScheduleProps) {
  const [dragState, setDragState] = useState<ScheduledDragState | null>(null)
  const dragStateRef = useRef<ScheduledDragState | null>(null)
  const snapTimerRef = useRef<number | null>(null)
  const frameRef = useRef<number | null>(null)
  const isDragging = dragState?.mode === 'dragging'
  const draggedEventId = dragState?.event.id ?? null

  useEffect(() => {
    dragStateRef.current = dragState
  }, [dragState])

  useEffect(
    () => () => {
      if (snapTimerRef.current !== null) {
        window.clearTimeout(snapTimerRef.current)
      }

      if (frameRef.current !== null) {
        window.cancelAnimationFrame(frameRef.current)
      }
    },
    [],
  )

  useEffect(() => {
    if (!isDragging) {
      return undefined
    }

    const handlePointerMove = (event: globalThis.PointerEvent) => {
      const activeDrag = dragStateRef.current

      if (!activeDrag || activeDrag.mode !== 'dragging') {
        return
      }

      setDragState({
        ...activeDrag,
        left: event.clientX - activeDrag.offsetX,
        top: event.clientY - activeDrag.offsetY,
      })
    }

    const handlePointerUp = (event: globalThis.PointerEvent) => {
      const activeDrag = dragStateRef.current

      if (!activeDrag || activeDrag.mode !== 'dragging') {
        return
      }

      const snap = getScheduleSnap(
        scheduleGridRef.current,
        event.clientX,
        event.clientY,
        activeDrag.event.durationMinutes,
      )

      if (!snap) {
        onReturnEventToPhysics(activeDrag.event, event.clientX, event.clientY)
        setDragState(null)
        return
      }

      const targetRect = getSnapVisualRect(snap)

      setDragState({
        ...activeDrag,
        mode: 'snapping',
      })

      frameRef.current = window.requestAnimationFrame(() => {
        setDragState({
          ...activeDrag,
          ...targetRect,
          mode: 'snapping',
        })
      })

      snapTimerRef.current = window.setTimeout(() => {
        onMoveEvent(activeDrag.event.id, snap)
        setDragState(null)
      }, 260)
    }

    window.addEventListener('pointermove', handlePointerMove)
    window.addEventListener('pointerup', handlePointerUp, { once: true })

    return () => {
      window.removeEventListener('pointermove', handlePointerMove)
      window.removeEventListener('pointerup', handlePointerUp)
    }
  }, [isDragging, onMoveEvent, onReturnEventToPhysics, scheduleGridRef])

  const handleEventPointerDown = useCallback(
    (event: ScheduledEvent, pointerEvent: PointerEvent<HTMLButtonElement>) => {
      if (pointerEvent.button !== 0) {
        return
      }

      const rect = pointerEvent.currentTarget.getBoundingClientRect()

      pointerEvent.preventDefault()
      pointerEvent.currentTarget.setPointerCapture(pointerEvent.pointerId)

      setDragState({
        event,
        mode: 'dragging',
        left: rect.left,
        top: rect.top,
        width: rect.width,
        height: rect.height,
        offsetX: pointerEvent.clientX - rect.left,
        offsetY: pointerEvent.clientY - rect.top,
      })
    },
    [],
  )

  return (
    <section className="h-full min-h-0 overflow-hidden rounded-[10px] border border-[#f1ddcb] bg-[#fffaf0]/88 shadow-[0_0_18px_rgba(127,84,45,0.11)] backdrop-blur">
      <div className="flex h-full min-h-0 flex-col px-7 pb-6 pt-5">
        <header className="mb-5">
          <h1 className="text-2xl font-extrabold text-[#3c3939]">My Week</h1>
        </header>

        <div className="grid min-h-0 flex-1 grid-cols-[46px_minmax(0,1fr)] grid-rows-[28px_minmax(0,1fr)] overflow-hidden">
          <div />

          <div className="grid" style={{ gridTemplateColumns: `repeat(${DAYS.length}, minmax(0, 1fr))` }}>
            {dayLabels.map((day) => (
              <div
                key={day}
                className="flex items-center justify-center text-xs font-extrabold text-[#575150]"
              >
                {day}
              </div>
            ))}
          </div>

          <div className="relative">
            {hourSlots.map((hour, index) => (
              <div
                key={hour}
                className="absolute right-3 whitespace-nowrap text-xs font-extrabold text-[#575150]"
                style={{
                  top: `${(index / HOUR_COUNT) * 100}%`,
                  transform:
                    index === 0
                      ? 'translateY(0)'
                      : index === HOUR_COUNT
                        ? 'translateY(-100%)'
                        : 'translateY(-50%)',
                }}
              >
                {formatHour(hour)}
              </div>
            ))}
          </div>

          <div
            ref={scheduleGridRef}
            className="relative overflow-hidden bg-transparent"
            data-testid="schedule-grid"
          >
            <div
              className="absolute inset-0 grid"
              style={{
                gridTemplateColumns: `repeat(${DAYS.length}, minmax(0, 1fr))`,
                gridTemplateRows: `repeat(${HOUR_COUNT}, minmax(0, 1fr))`,
              }}
            >
              {Array.from({ length: DAYS.length * HOUR_COUNT }, (_, index) => (
                <div
                  key={index}
                  className="border-l border-t border-[#efdccc] bg-transparent transition-colors hover:bg-[#fff4dc]/70"
                />
              ))}
            </div>

            <div className="pointer-events-none absolute inset-y-0 right-0 w-px bg-[#efdccc]" />
            <div className="pointer-events-none absolute bottom-0 left-0 right-0 h-px bg-[#efdccc]" />

            {events.map((event) => (
              <button
                key={event.id}
                type="button"
                className="scheduled-event absolute flex min-w-0 touch-none select-none items-center justify-center rounded-[10px] px-2 text-center text-sm font-bold text-white shadow-sm outline-none transition hover:scale-[1.02] focus-visible:ring-4 focus-visible:ring-[#ffd9c8]"
                style={{
                  ...getEventStyle(event),
                  opacity: draggedEventId === event.id ? 0 : 1,
                }}
                title={`${event.activityName} - ${event.durationLabel}`}
                aria-label={`Move ${event.activityName}`}
                data-testid="scheduled-event"
                onPointerDown={(pointerEvent) => handleEventPointerDown(event, pointerEvent)}
              >
                <span className="truncate">{event.activityName}</span>
              </button>
            ))}
          </div>
        </div>
      </div>

      {dragState ? (
        <button
          type="button"
          className="scheduled-event fixed z-[80] flex touch-none select-none items-center justify-center rounded-[10px] px-2 text-center text-sm font-bold text-white shadow-sm"
          style={{
            left: dragState.left,
            top: dragState.top,
            width: dragState.width,
            height: dragState.height,
            minHeight: 26,
            pointerEvents: 'none',
            backgroundColor: dragState.event.color,
            transform: dragState.mode === 'dragging' ? 'scale(1.04)' : 'scale(1)',
            transition:
              dragState.mode === 'snapping'
                ? 'left 240ms ease, top 240ms ease, width 240ms ease, height 240ms ease, transform 240ms ease'
                : 'transform 140ms ease',
          }}
          aria-hidden="true"
        >
          <span className="truncate">{dragState.event.activityName}</span>
        </button>
      ) : null}
    </section>
  )
}

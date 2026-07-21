import {
  CSSProperties,
  PointerEvent,
  RefObject,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import { createPortal } from 'react-dom'
import {
  DAYS,
  formatHour,
  HOUR_COUNT,
  PlannerViewConfig,
  PlannerSettings,
  PHYSICS_TASK_HEIGHT,
  PHYSICS_TASK_WIDTH,
  ScheduledEvent,
  ScheduleSnap,
  SCHEDULE_SNAP_SLOT_COUNT,
  START_HOUR,
  TOTAL_SCHEDULE_MINUTES,
  ViewportRect,
  snapScheduleStartOffset,
} from '../types/planner'
import expandIcon from '../assets/expand.png'
import { getBlockTextColor } from '../utils/blockColor'

type WeeklyScheduleProps = {
  events: ScheduledEvent[]
  config?: PlannerViewConfig
  scheduleGridRef: RefObject<HTMLDivElement | null>
  scheduleExportRef: RefObject<HTMLElement | null>
  trashRef: RefObject<HTMLDivElement | null>
  settings: PlannerSettings
  onMoveEvent: (eventId: string, snap: ScheduleSnap) => boolean
  onReturnEventToPhysics: (event: ScheduledEvent, clientX: number, clientY: number) => void
  onDeleteEvent: (eventId: string) => void
  onTrashProximityChange: (isNearTrash: boolean) => void
}

type ScheduledDragMode = 'dragging' | 'snapping'

type ScheduledDragState = ViewportRect & {
  event: ScheduledEvent
  mode: ScheduledDragMode
  offsetX: number
  offsetY: number
  sourceWidth: number
  sourceHeight: number
  startX: number
  startY: number
  hasMoved: boolean
  wasSelected: boolean
  isReturningToPhysics: boolean
}

type EventLayout = {
  column: number
  columns: number
}

const EVENT_HORIZONTAL_INSET = 6
const EVENT_COLUMN_GAP = 2
const CLICK_MOVE_THRESHOLD = 6

const clamp = (value: number, min: number, max: number) =>
  Math.min(Math.max(value, min), max)

const getEventEndMinute = (event: ScheduledEvent) => event.startMinute + event.durationMinutes

const formatClock = (minuteOfDay: number) => {
  const hour = Math.floor(minuteOfDay / 60)
  const minute = minuteOfDay % 60
  const suffix = hour >= 12 ? 'p.m.' : 'a.m.'
  const hour12 = hour % 12 === 0 ? 12 : hour % 12

  if (minute === 0) {
    return `${hour12} ${suffix}`
  }

  return `${hour12}:${String(minute).padStart(2, '0')} ${suffix}`
}

const getScheduleSnap = (
  scheduleGrid: HTMLDivElement | null,
  clientX: number,
  clientY: number,
  durationMinutes: number,
  dayCount: number,
  startHour: number,
  totalMinutes: number,
  snapY = clientY,
): ScheduleSnap | null => {
  if (!scheduleGrid) {
    return null
  }

  const rect = scheduleGrid.getBoundingClientRect()
  const scheduleSurface = scheduleGrid.closest<HTMLElement>('.weekly-schedule-surface')
  const surfaceRect = scheduleSurface?.getBoundingClientRect()
  const visibleLeft = surfaceRect ? Math.max(rect.left, surfaceRect.left) : rect.left
  const visibleRight = surfaceRect ? Math.min(rect.right, surfaceRect.right) : rect.right
  const visibleTop = surfaceRect ? Math.max(rect.top, surfaceRect.top) : rect.top
  const visibleBottom = surfaceRect ? Math.min(rect.bottom, surfaceRect.bottom) : rect.bottom

  if (
    clientX < visibleLeft ||
    clientX > visibleRight ||
    clientY < visibleTop ||
    clientY > visibleBottom
  ) {
    return null
  }

  const dayWidth = rect.width / dayCount
  const dayIndex = clamp(Math.floor((clientX - rect.left) / dayWidth), 0, dayCount - 1)
  const columnLeft = rect.left + dayIndex * dayWidth
  const columnRight = columnLeft + dayWidth

  if (columnLeft < visibleLeft || columnRight > visibleRight) {
    return null
  }

  const rawOffsetMinutes = ((snapY - rect.top) / rect.height) * totalMinutes
  const maxOffset = Math.max(0, totalMinutes - durationMinutes)
  const startOffsetMinutes = Math.min(snapScheduleStartOffset(rawOffsetMinutes, durationMinutes, totalMinutes), maxOffset)
  const hourIndex = Math.floor(startOffsetMinutes / 60)
  const startMinute = startHour * 60 + startOffsetMinutes
  const durationHeight = (durationMinutes / totalMinutes) * rect.height

  return {
    dayIndex,
    hourIndex,
    startMinute,
    targetRect: {
      left: rect.left + dayIndex * dayWidth,
      top: rect.top + (startOffsetMinutes / totalMinutes) * rect.height,
      width: dayWidth,
      height: durationHeight,
    },
  }
}

const getOverlapLayouts = (events: ScheduledEvent[], allowOverlap: boolean, dayCount: number) => {
  const layouts = new Map<string, EventLayout>()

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

        layouts.set(event.id, {
          column,
          columns: 1,
        })
      })

      const columns = Math.max(1, columnEnds.length)
      cluster.forEach((event) => {
        const currentLayout = layouts.get(event.id)

        if (currentLayout) {
          layouts.set(event.id, {
            ...currentLayout,
            columns,
          })
        }
      })
    })
  })

  return layouts
}

const getEventStyle = (
  event: ScheduledEvent,
  layout: EventLayout,
  dayCount: number,
  startHour: number,
  totalMinutes: number,
): CSSProperties => {
  const topPercent = ((event.startMinute - startHour * 60) / totalMinutes) * 100
  const heightPercent = (event.durationMinutes / totalMinutes) * 100
  const dayWidthPercent = 100 / dayCount
  const columnWidthPercent = dayWidthPercent / layout.columns
  const leftPercent = event.dayIndex * dayWidthPercent + layout.column * columnWidthPercent
  const horizontalOffset = EVENT_HORIZONTAL_INSET + layout.column * EVENT_COLUMN_GAP
  const horizontalInset = (EVENT_HORIZONTAL_INSET * 2) / layout.columns + EVENT_COLUMN_GAP

  return {
    left: `calc(${leftPercent}% + ${horizontalOffset}px)`,
    top: `${topPercent}%`,
    width: `calc(${columnWidthPercent}% - ${horizontalInset}px)`,
    height: `${heightPercent}%`,
  }
}

const getSnapVisualRect = (snap: ScheduleSnap): ViewportRect => ({
  left: snap.targetRect.left + EVENT_HORIZONTAL_INSET,
  top: snap.targetRect.top,
  width: Math.max(48, snap.targetRect.width - EVENT_HORIZONTAL_INSET * 2),
  height: snap.targetRect.height,
})

const getPhysicsPreviewRect = (clientX: number, clientY: number): ViewportRect => ({
  left: clientX - PHYSICS_TASK_WIDTH / 2,
  top: clientY - PHYSICS_TASK_HEIGHT / 2,
  width: PHYSICS_TASK_WIDTH,
  height: PHYSICS_TASK_HEIGHT,
})

const isNearTrash = (
  trashElement: HTMLDivElement | null,
  clientX: number,
  clientY: number,
) => {
  if (!trashElement) {
    return false
  }

  const rect = trashElement.getBoundingClientRect()
  const magnet = 86

  return (
    clientX >= rect.left - magnet &&
    clientX <= rect.right + magnet &&
    clientY >= rect.top - magnet &&
    clientY <= rect.bottom + magnet
  )
}

const getEventDensityClass = (event: ScheduledEvent) => {
  if (event.durationMinutes <= 15) {
    return 'scheduled-event--quarter'
  }

  if (event.durationMinutes <= 30) {
    return 'scheduled-event--half'
  }

  if (event.durationMinutes <= 45) {
    return 'scheduled-event--three-quarter'
  }

  return ''
}

const MAX_WORDS_TO_FIT = 5

function ScheduledEventLabel({ name, showTime }: { name: string; showTime: boolean }) {
  const labelRef = useRef<HTMLSpanElement | null>(null)
  const wordCount = name.trim().split(/\s+/).filter(Boolean).length
  const shouldFit = wordCount <= MAX_WORDS_TO_FIT

  useLayoutEffect(() => {
    if (!shouldFit || !labelRef.current) return

    const label = labelRef.current
    const block = label.parentElement
    if (!block) return

    const fitText = () => {
      const availableHeight = Math.max(8, block.clientHeight - (showTime ? 15 : 4))
      let fontSize = 14
      label.style.fontSize = `${fontSize}px`

      while (fontSize > 7 && label.scrollHeight > availableHeight) {
        fontSize -= 0.5
        label.style.fontSize = `${fontSize}px`
      }
    }

    fitText()
    const observer = new ResizeObserver(fitText)
    observer.observe(block)
    return () => observer.disconnect()
  }, [name, shouldFit, showTime])

  return (
    <span
      ref={labelRef}
      className={`scheduled-event-label max-w-full ${shouldFit ? 'scheduled-event-label--fit' : 'truncate'}`}
      title={shouldFit ? undefined : name}
    >
      {name}
    </span>
  )
}

export function WeeklySchedule({
  events,
  config,
  scheduleGridRef,
  scheduleExportRef,
  trashRef,
  settings,
  onMoveEvent,
  onReturnEventToPhysics,
  onDeleteEvent,
  onTrashProximityChange,
}: WeeklyScheduleProps) {
  const dayLabels = config?.dayLabels ?? DAYS.map((day) => day.slice(0, 3).toUpperCase())
  const isItinerary = config?.mode === 'itinerary'
  const isScrollableItinerary = isItinerary && dayLabels.length > 7
  const itineraryLaneWidth = 128
  const startHour = config?.startHour ?? START_HOUR
  const endHour = config?.endHour ?? startHour + HOUR_COUNT
  const hourCount = endHour - startHour
  const isVerticallyScrollable = hourCount > 16
  const totalMinutes = hourCount * 60
  const hourSlots = Array.from({ length: hourCount + 1 }, (_, index) => startHour + index)
  const snapSlotCount = totalMinutes / 15
  const snapTicks = Array.from({ length: snapSlotCount - 1 }, (_, index) => index + 1).filter((slot) => slot % 4 !== 0)
  const [isExpanded, setIsExpanded] = useState(false)
  const [dragState, setDragState] = useState<ScheduledDragState | null>(null)
  const [selectedEventId, setSelectedEventId] = useState<string | null>(null)
  const [deletingEventIds, setDeletingEventIds] = useState<string[]>([])
  const regularGridRef = useRef<HTMLDivElement | null>(null)
  const expandedGridRef = useRef<HTMLDivElement | null>(null)
  const dragStateRef = useRef<ScheduledDragState | null>(null)
  const snapTimerRef = useRef<number | null>(null)
  const frameRef = useRef<number | null>(null)
  const isDragging = dragState?.mode === 'dragging'
  const draggedEventId = dragState?.event.id ?? null
  const hasDraggedEventMoved = dragState?.hasMoved ?? false
  const eventLayouts = useMemo(
    () => getOverlapLayouts(events, settings.allowOverlap, dayLabels.length),
    [events, settings.allowOverlap, dayLabels.length],
  )

  const syncSharedScheduleGridRef = useCallback(() => {
    scheduleGridRef.current = expandedGridRef.current ?? regularGridRef.current
  }, [scheduleGridRef])

  const setRegularGridRef = useCallback(
    (node: HTMLDivElement | null) => {
      regularGridRef.current = node
      syncSharedScheduleGridRef()
    },
    [syncSharedScheduleGridRef],
  )

  const setExpandedGridRef = useCallback(
    (node: HTMLDivElement | null) => {
      expandedGridRef.current = node
      syncSharedScheduleGridRef()
    },
    [syncSharedScheduleGridRef],
  )

  const getActiveScheduleGrid = useCallback(
    () => expandedGridRef.current ?? regularGridRef.current,
    [],
  )

  useEffect(() => {
    dragStateRef.current = dragState
  }, [dragState])

  useEffect(() => {
    if (!isExpanded) {
      return undefined
    }

    const previousOverflow = document.body.style.overflow
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsExpanded(false)
      }
    }

    document.body.style.overflow = 'hidden'
    window.addEventListener('keydown', handleKeyDown)

    return () => {
      document.body.style.overflow = previousOverflow
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [isExpanded])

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
    if (!selectedEventId) {
      return undefined
    }

    const handlePointerDown = (event: globalThis.PointerEvent) => {
      const target = event.target

      if (!(target instanceof HTMLElement)) {
        return
      }

      if (target.closest(`[data-scheduled-id="${selectedEventId}"]`)) {
        return
      }

      setSelectedEventId(null)
    }

    window.addEventListener('pointerdown', handlePointerDown, true)

    return () => window.removeEventListener('pointerdown', handlePointerDown, true)
  }, [selectedEventId])

  useEffect(() => {
    if (!isDragging) {
      return undefined
    }

    const handlePointerMove = (event: globalThis.PointerEvent) => {
      const activeDrag = dragStateRef.current

      if (!activeDrag || activeDrag.mode !== 'dragging') {
        return
      }

      const distance = Math.hypot(event.clientX - activeDrag.startX, event.clientY - activeDrag.startY)
      const hasMoved = activeDrag.hasMoved || distance > CLICK_MOVE_THRESHOLD
      const snap = hasMoved
        ? getScheduleSnap(
            getActiveScheduleGrid(),
            event.clientX,
            event.clientY,
            activeDrag.event.durationMinutes,
            dayLabels.length,
            startHour,
            totalMinutes,
            event.clientY - activeDrag.offsetY,
          )
        : null
      const sourceRect = {
        left: event.clientX - activeDrag.offsetX,
        top: event.clientY - activeDrag.offsetY,
        width: activeDrag.sourceWidth,
        height: activeDrag.sourceHeight,
      }

      setDragState({
        ...activeDrag,
        ...(snap
          ? getSnapVisualRect(snap)
          : hasMoved
            ? isExpanded
              ? sourceRect
              : getPhysicsPreviewRect(event.clientX, event.clientY)
            : sourceRect),
        hasMoved,
        isReturningToPhysics: hasMoved && !snap && !isExpanded,
      })
      onTrashProximityChange(
        !isExpanded && isNearTrash(trashRef.current, event.clientX, event.clientY),
      )
    }

    const handlePointerUp = (event: globalThis.PointerEvent) => {
      const activeDrag = dragStateRef.current

      if (!activeDrag || activeDrag.mode !== 'dragging') {
        return
      }

      onTrashProximityChange(false)

      const distance = Math.hypot(event.clientX - activeDrag.startX, event.clientY - activeDrag.startY)
      const hasMoved = activeDrag.hasMoved || distance > CLICK_MOVE_THRESHOLD

      if (!hasMoved) {
        setSelectedEventId(activeDrag.wasSelected ? null : activeDrag.event.id)
        setDragState(null)
        return
      }

      if (!isExpanded && isNearTrash(trashRef.current, event.clientX, event.clientY)) {
        setSelectedEventId(null)
        setDragState(null)
        onDeleteEvent(activeDrag.event.id)
        return
      }

      const snap = getScheduleSnap(
        getActiveScheduleGrid(),
        event.clientX,
        event.clientY,
        activeDrag.event.durationMinutes,
        dayLabels.length,
        startHour,
        totalMinutes,
        event.clientY - activeDrag.offsetY,
      )

      if (!snap) {
        setDragState(null)

        if (!isExpanded) {
          onReturnEventToPhysics(activeDrag.event, event.clientX, event.clientY)
        }

        return
      }

      const targetRect = getSnapVisualRect(snap)

      setDragState({
        ...activeDrag,
        mode: 'snapping',
        isReturningToPhysics: false,
      })

      frameRef.current = window.requestAnimationFrame(() => {
        setDragState({
          ...activeDrag,
          ...targetRect,
          mode: 'snapping',
          isReturningToPhysics: false,
        })
      })

      snapTimerRef.current = window.setTimeout(() => {
        const didMove = onMoveEvent(activeDrag.event.id, snap)
        setDragState(didMove ? null : activeDrag)
        window.requestAnimationFrame(() => setDragState(null))
      }, 260)
    }

    window.addEventListener('pointermove', handlePointerMove)
    window.addEventListener('pointerup', handlePointerUp, { once: true })

    return () => {
      window.removeEventListener('pointermove', handlePointerMove)
      window.removeEventListener('pointerup', handlePointerUp)
    }
  }, [
    getActiveScheduleGrid,
    isExpanded,
    isDragging,
    onDeleteEvent,
    onMoveEvent,
    onReturnEventToPhysics,
    onTrashProximityChange,
    trashRef,
    dayLabels.length,
    startHour,
    totalMinutes,
  ])

  const handleEventPointerDown = useCallback(
    (event: ScheduledEvent, pointerEvent: PointerEvent<HTMLButtonElement>) => {
      if (pointerEvent.button !== 0) {
        return
      }

      const rect = pointerEvent.currentTarget.getBoundingClientRect()

      pointerEvent.preventDefault()
      pointerEvent.currentTarget.setPointerCapture(pointerEvent.pointerId)
      setSelectedEventId(null)
      onTrashProximityChange(
        !isExpanded && isNearTrash(trashRef.current, pointerEvent.clientX, pointerEvent.clientY),
      )

      setDragState({
        event,
        mode: 'dragging',
        left: rect.left,
        top: rect.top,
        width: rect.width,
        height: rect.height,
        offsetX: pointerEvent.clientX - rect.left,
        offsetY: pointerEvent.clientY - rect.top,
        sourceWidth: rect.width,
        sourceHeight: rect.height,
        startX: pointerEvent.clientX,
        startY: pointerEvent.clientY,
        hasMoved: false,
        wasSelected: selectedEventId === event.id,
        isReturningToPhysics: false,
      })
    },
    [isExpanded, onTrashProximityChange, selectedEventId, trashRef],
  )

  const handleDeleteSelectedEvent = useCallback(
    (eventId: string) => {
      setSelectedEventId(null)
      setDeletingEventIds((current) => [...current, eventId])
      window.setTimeout(() => {
        onDeleteEvent(eventId)
        setDeletingEventIds((current) => current.filter((id) => id !== eventId))
      }, 180)
    },
    [onDeleteEvent],
  )

  const dragPreview = dragState ? (
    <button
      type="button"
      className={`scheduled-event-drag-preview fixed flex touch-none select-none items-center justify-center rounded-[10px] px-2 text-center text-sm font-bold text-white shadow-sm ${getEventDensityClass(dragState.event)}`}
      style={{
        left: dragState.left,
        top: dragState.top,
        width: dragState.width,
        height: dragState.height,
        zIndex: 1000,
        pointerEvents: 'none',
        backgroundColor: dragState.event.color,
        color: getBlockTextColor(dragState.event.color),
        borderRadius: dragState.isReturningToPhysics ? 8 : 10,
        transform:
          dragState.mode === 'dragging' && !dragState.isReturningToPhysics
            ? 'scale(1.04)'
            : 'scale(1)',
        transition:
          dragState.mode === 'snapping'
            ? 'left 240ms ease, top 240ms ease, width 240ms ease, height 240ms ease, transform 240ms ease'
            : 'transform 140ms ease',
      }}
      aria-hidden="true"
    >
      <span className="truncate">{dragState.event.activityName}</span>
    </button>
  ) : null

  const renderScheduleSurface = (surface: 'regular' | 'expanded') => {
    const isExpandedSurface = surface === 'expanded'
    const horizontalPadding = isExpandedSurface ? 68 : 48
    const itineraryGridWidth = 48 + dayLabels.length * itineraryLaneWidth + horizontalPadding
    const gridStyle = isScrollableItinerary || isVerticallyScrollable
      ? {
          ...(isScrollableItinerary ? {
          gridTemplateColumns: `48px ${dayLabels.length * itineraryLaneWidth}px`,
          width: `${itineraryGridWidth}px`,
          } : {}),
          ...(isVerticallyScrollable ? { minHeight: `${hourCount * (isExpandedSurface ? 52 : 42) + (isExpandedSurface ? 86 : 54)}px` } : {}),
        }
      : undefined

    return (
      <div className="relative h-full min-h-0">
      <section
        ref={isExpandedSurface ? undefined : scheduleExportRef}
        className={`weekly-schedule-surface relative h-full min-h-0 ${(isScrollableItinerary || isVerticallyScrollable) ? 'schedule-scroll overflow-auto' : 'overflow-hidden'} rounded-xl border border-[#ece4da] bg-[#fffdf9]/95 shadow-[0_8px_28px_rgba(51,65,85,0.08)] backdrop-blur ${
          isExpandedSurface ? 'weekly-schedule-surface--expanded' : ''
        } ${isItinerary ? 'weekly-schedule-surface--itinerary' : ''}`}
        data-testid={isExpandedSurface ? 'expanded-weekly-schedule' : 'weekly-schedule'}
      >
        <div
          className={`grid h-full min-h-0 grid-cols-[48px_minmax(0,1fr)] grid-rows-[34px_minmax(0,1fr)] overflow-hidden ${
            isExpandedSurface ? 'px-4 pb-4 pt-4 sm:px-6 sm:pb-6 sm:pt-5' : 'px-6 pb-5 pt-3'
          }`}
          style={gridStyle}
        >
          <div />

          <div className="grid" style={{ gridTemplateColumns: `repeat(${dayLabels.length}, minmax(0, 1fr))` }}>
            {dayLabels.map((day) => (
              <div
                key={day}
                className="schedule-day-label flex items-center justify-center text-xs font-semibold tracking-wide text-slate-600"
              >
                {day}
              </div>
            ))}
          </div>

          <div className="relative">
            {hourSlots.map((hour, index) => (
              <div
                key={hour}
                className="schedule-hour-label absolute right-3 whitespace-nowrap text-[11px] font-medium text-slate-500"
                style={{
                  top: `${(index / hourCount) * 100}%`,
                  transform:
                    index === 0
                      ? 'translateY(0)'
                      : index === hourCount
                        ? 'translateY(-100%)'
                        : 'translateY(-50%)',
                }}
              >
                {formatHour(hour)}
              </div>
            ))}
          </div>

          <div
            ref={isExpandedSurface ? setExpandedGridRef : setRegularGridRef}
            className="relative overflow-visible bg-transparent"
            data-testid={isExpandedSurface ? 'expanded-schedule-grid' : 'schedule-grid'}
          >
            <div
              className="absolute inset-0 grid"
              style={{
                gridTemplateColumns: `repeat(${dayLabels.length}, minmax(0, 1fr))`,
                gridTemplateRows: `repeat(${hourCount}, minmax(0, 1fr))`,
              }}
            >
              {Array.from({ length: dayLabels.length * hourCount }, (_, index) => (
                <div
                  key={index}
                  className="border-l border-t border-slate-200/90 bg-transparent transition-colors hover:bg-sky-50/60"
                />
              ))}
            </div>

            <div className="pointer-events-none absolute inset-0">
              {(isItinerary ? [] : dayLabels.slice(0, 1)).map((day, dayIndex) =>
                snapTicks.map((slot) => (
                  <div
                    key={`${day}-${slot}`}
                    className="absolute h-px rounded-full bg-slate-300"
                    style={{
                      left: `calc(${(dayIndex / dayLabels.length) * 100}% + 1px)`,
                      top: `${(slot / snapSlotCount) * 100}%`,
                      width: slot % 2 === 0 ? 14 : 9,
                    }}
                  />
                )),
              )}
            </div>

            <div className="pointer-events-none absolute inset-y-0 right-0 w-px bg-slate-200" />
            <div className="pointer-events-none absolute bottom-0 left-0 right-0 h-px bg-slate-200" />

            {events.map((event) => {
              const layout = eventLayouts.get(event.id) ?? { column: 0, columns: 1 }
              const timeLabel = `${formatClock(event.startMinute)} - ${formatClock(getEventEndMinute(event))}`
              const isSelected = selectedEventId === event.id

              return (
                <div
                  key={event.id}
                  className={`scheduled-event-shell absolute min-w-0 ${
                    isSelected ? 'scheduled-event-selected' : ''
                  } ${deletingEventIds.includes(event.id) ? 'scheduled-event-deleting' : ''}`}
                  style={{
                    ...getEventStyle(event, layout, dayLabels.length, startHour, totalMinutes),
                    opacity: draggedEventId === event.id && hasDraggedEventMoved ? 0 : 1,
                  }}
                  data-scheduled-id={event.id}
                >
                  <button
                    type="button"
                    className={`scheduled-event flex h-full w-full touch-none select-none flex-col items-center justify-center rounded-[10px] px-2 text-center text-sm font-bold leading-tight text-white shadow-sm outline-none transition hover:scale-[1.02] focus-visible:ring-4 focus-visible:ring-[#ffd9c8] ${getEventDensityClass(event)}`}
                    style={{ backgroundColor: event.color, color: getBlockTextColor(event.color) }}
                    title={`${event.activityName} - ${event.durationLabel}`}
                    aria-label={`Move ${event.activityName}`}
                    data-testid="scheduled-event"
                    onPointerDown={(pointerEvent) => handleEventPointerDown(event, pointerEvent)}
                  >
                    <ScheduledEventLabel name={event.activityName} showTime={settings.showTimeOnBlock} />
                    {settings.showTimeOnBlock ? (
                      <span className="scheduled-event-time mt-0.5 max-w-full truncate text-[10px] font-bold opacity-90">
                        {timeLabel}
                      </span>
                    ) : null}
                  </button>

                  {isSelected ? (
                    <button
                      type="button"
                      className="delete-tab"
                      style={{ backgroundColor: event.color }}
                      aria-label={`Delete ${event.activityName}`}
                      onClick={() => handleDeleteSelectedEvent(event.id)}
                    >
                      <span className="delete-tab-icon" aria-hidden="true">
                        <span />
                        <span />
                      </span>
                    </button>
                  ) : null}
                </div>
              )
            })}
          </div>
        </div>

      </section>
        {!isExpandedSurface ? (
          <button
            type="button"
            className="schedule-expand-button absolute z-30 grid place-items-center rounded-tl-lg bg-[#fffaf0]/95 p-[3px] shadow-[0_2px_8px_rgba(91,57,37,0.18)] transition hover:scale-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#ffd9c8]"
            aria-label="Expand schedule"
            onClick={() => setIsExpanded(true)}
          >
            <img className="h-full w-full object-contain" src={expandIcon} alt="" aria-hidden="true" />
          </button>
        ) : null}
      </div>
    )
  }

  return (
    <>
      {renderScheduleSurface('regular')}

      {isExpanded
        ? createPortal(
            <div
              className="fixed inset-0 z-[110] flex items-center justify-center bg-[#2f2924]/35 p-3 sm:p-4"
              role="dialog"
              aria-modal="true"
              aria-label="Expanded weekly schedule"
              onClick={() => setIsExpanded(false)}
            >
              <div
                className="relative h-[min(86vh,624px)] min-h-[430px] w-[min(94vw,1288px)]"
                onClick={(event) => event.stopPropagation()}
              >
                {renderScheduleSurface('expanded')}
              </div>
            </div>,
            document.body,
          )
        : null}

      {dragPreview ? createPortal(dragPreview, document.body) : null}
    </>
  )
}

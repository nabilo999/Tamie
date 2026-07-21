import { CSSProperties, PointerEvent, RefObject, useCallback, useEffect, useRef, useState } from 'react'
import {
  DAYS,
  PlannerViewConfig,
  PhysicsTask,
  ScheduleSnap,
  START_HOUR,
  TOTAL_SCHEDULE_MINUTES,
  ViewportRect,
  snapScheduleStartOffset,
} from '../types/planner'

const clamp = (value: number, min: number, max: number) =>
  Math.min(Math.max(value, min), max)

const SNAP_PREVIEW_HORIZONTAL_INSET = 6

type DragMode = 'dragging' | 'snapping'

type DragVisual = ViewportRect & {
  mode: DragMode
  offsetX: number
  offsetY: number
  sourceWidth: number
  sourceHeight: number
}

type UseDragAndSnapOptions = {
  block: PhysicsTask
  scheduleGridRef: RefObject<HTMLDivElement | null>
  trashRef: RefObject<HTMLDivElement | null>
  startDrag: (id: string) => void
  moveDrag: (id: string, clientX: number, clientY: number) => void
  releaseToPhysics: (id: string, clientX: number, clientY: number) => void
  removeBlock: (id: string) => void
  onScheduleBlock: (block: PhysicsTask, snap: ScheduleSnap) => boolean
  onTrashProximityChange: (isNearTrash: boolean) => void
  plannerConfig?: PlannerViewConfig
}

const getScheduleSnap = (
  scheduleGrid: HTMLDivElement | null,
  clientX: number,
  clientY: number,
  durationMinutes: number,
  snapY = clientY,
  dayCount: number = DAYS.length,
  startHour: number = START_HOUR,
  totalMinutes: number = TOTAL_SCHEDULE_MINUTES,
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
  const startOffsetMinutes = Math.min(snapScheduleStartOffset(rawOffsetMinutes, durationMinutes, totalMinutes), Math.max(0, totalMinutes - durationMinutes))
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

const getSnapVisualRect = (snap: ScheduleSnap): ViewportRect => {
  return {
    left: snap.targetRect.left + SNAP_PREVIEW_HORIZONTAL_INSET,
    top: snap.targetRect.top,
    width: Math.max(48, snap.targetRect.width - SNAP_PREVIEW_HORIZONTAL_INSET * 2),
    height: snap.targetRect.height,
  }
}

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

export const useDragAndSnap = ({
  block,
  scheduleGridRef,
  trashRef,
  startDrag,
  moveDrag,
  releaseToPhysics,
  removeBlock,
  onScheduleBlock,
  onTrashProximityChange,
  plannerConfig,
}: UseDragAndSnapOptions) => {
  const [visual, setVisual] = useState<DragVisual | null>(null)
  const visualRef = useRef<DragVisual | null>(null)
  const blockRef = useRef(block)
  const snapTimerRef = useRef<number | null>(null)
  const frameRef = useRef<number | null>(null)
  const isActivelyDragging = visual?.mode === 'dragging'

  useEffect(() => {
    visualRef.current = visual
  }, [visual])

  useEffect(() => {
    blockRef.current = block
  }, [block])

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

  const completeSnap = useCallback(
    (snap: ScheduleSnap, clientX: number, clientY: number) => {
      const activeBlock = blockRef.current
      const wasScheduled = onScheduleBlock(activeBlock, snap)

      if (wasScheduled) {
        removeBlock(activeBlock.id)
      } else {
        releaseToPhysics(activeBlock.id, clientX, clientY)
      }

      setVisual(null)
    },
    [onScheduleBlock, releaseToPhysics, removeBlock],
  )

  useEffect(() => {
    if (!isActivelyDragging) {
      return undefined
    }

    const handlePointerMove = (event: globalThis.PointerEvent) => {
      const activeVisual = visualRef.current

      if (!activeVisual || activeVisual.mode !== 'dragging') {
        return
      }

      const nextLeft = event.clientX - activeVisual.offsetX
      const nextTop = event.clientY - activeVisual.offsetY
      const snap = getScheduleSnap(
        scheduleGridRef.current,
        event.clientX,
        event.clientY,
        blockRef.current.durationMinutes,
        event.clientY - activeVisual.offsetY,
        plannerConfig?.dayLabels.length,
        plannerConfig?.startHour,
        plannerConfig ? (plannerConfig.endHour - plannerConfig.startHour) * 60 : undefined,
      )

      setVisual({
        ...activeVisual,
        ...(snap
          ? getSnapVisualRect(snap)
          : {
              left: nextLeft,
              top: nextTop,
              width: activeVisual.sourceWidth,
              height: activeVisual.sourceHeight,
            }),
      })
      moveDrag(block.id, event.clientX, event.clientY)
      onTrashProximityChange(isNearTrash(trashRef.current, event.clientX, event.clientY))
    }

    const handlePointerUp = (event: globalThis.PointerEvent) => {
      const activeVisual = visualRef.current

      if (!activeVisual || activeVisual.mode !== 'dragging') {
        return
      }

      onTrashProximityChange(false)

      if (isNearTrash(trashRef.current, event.clientX, event.clientY)) {
        setVisual(null)
        removeBlock(block.id)
        return
      }

      const snap = getScheduleSnap(
        scheduleGridRef.current,
        event.clientX,
        event.clientY,
        blockRef.current.durationMinutes,
        event.clientY - activeVisual.offsetY,
        plannerConfig?.dayLabels.length,
        plannerConfig?.startHour,
        plannerConfig ? (plannerConfig.endHour - plannerConfig.startHour) * 60 : undefined,
      )

      if (!snap) {
        setVisual(null)
        releaseToPhysics(block.id, event.clientX, event.clientY)
        return
      }

      const target = getSnapVisualRect(snap)

      setVisual({
        ...activeVisual,
        mode: 'snapping',
      })

      frameRef.current = window.requestAnimationFrame(() => {
        setVisual({
          ...activeVisual,
          ...target,
          mode: 'snapping',
        })
      })

      snapTimerRef.current = window.setTimeout(
        () => completeSnap(snap, event.clientX, event.clientY),
        280,
      )
    }

    window.addEventListener('pointermove', handlePointerMove)
    window.addEventListener('pointerup', handlePointerUp, { once: true })

    return () => {
      window.removeEventListener('pointermove', handlePointerMove)
      window.removeEventListener('pointerup', handlePointerUp)
    }
  }, [
    block.id,
    completeSnap,
    isActivelyDragging,
    moveDrag,
    onTrashProximityChange,
    releaseToPhysics,
    removeBlock,
    scheduleGridRef,
    trashRef,
    plannerConfig,
  ])

  const handlePointerDown = useCallback(
    (event: PointerEvent<HTMLButtonElement>) => {
      if (event.button !== 0) {
        return
      }

      const rect = event.currentTarget.getBoundingClientRect()
      const offsetX = event.clientX - rect.left
      const offsetY = event.clientY - rect.top

      event.preventDefault()
      event.currentTarget.setPointerCapture(event.pointerId)

      startDrag(block.id)
      onTrashProximityChange(isNearTrash(trashRef.current, event.clientX, event.clientY))
      setVisual({
        mode: 'dragging',
        left: rect.left,
        top: rect.top,
        width: rect.width,
        height: rect.height,
        offsetX,
        offsetY,
        sourceWidth: rect.width,
        sourceHeight: rect.height,
      })
    },
    [block.id, onTrashProximityChange, startDrag, trashRef],
  )

  const visualStyle: CSSProperties | null = visual
    ? {
        position: 'fixed',
        left: visual.left,
        top: visual.top,
        width: visual.width,
        height: visual.height,
        zIndex: 70,
        pointerEvents: 'none',
        transform: visual.mode === 'dragging' ? 'scale(1.05)' : 'scale(1)',
        transition:
          visual.mode === 'snapping'
            ? 'left 260ms ease, top 260ms ease, width 260ms ease, height 260ms ease, transform 260ms ease'
            : 'transform 140ms ease',
      }
    : null

  return {
    isDragging: visual?.mode === 'dragging',
    isSnapping: visual?.mode === 'snapping',
    visualStyle,
    bind: {
      onPointerDown: handlePointerDown,
    },
  }
}

import { CSSProperties, PointerEvent, RefObject, useCallback, useEffect, useRef, useState } from 'react'
import {
  DAYS,
  HOUR_COUNT,
  PhysicsTask,
  ScheduleSnap,
  START_HOUR,
  TOTAL_SCHEDULE_MINUTES,
  ViewportRect,
} from '../types/planner'

const clamp = (value: number, min: number, max: number) =>
  Math.min(Math.max(value, min), max)

type DragMode = 'dragging' | 'snapping'

type DragVisual = ViewportRect & {
  mode: DragMode
  offsetX: number
  offsetY: number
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
}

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
  const hourIndex = clamp(
    Math.floor((clientY - rect.top) / hourHeight),
    0,
    maxStartHourIndex,
  )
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

      setVisual({
        ...activeVisual,
        left: nextLeft,
        top: nextTop,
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
      )

      if (!snap) {
        setVisual(null)
        releaseToPhysics(block.id, event.clientX, event.clientY)
        return
      }

      const inset = 6
      const target = {
        left: snap.targetRect.left + inset,
        top: snap.targetRect.top + inset,
        width: Math.max(48, snap.targetRect.width - inset * 2),
        height: Math.max(32, snap.targetRect.height - inset * 2),
      }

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

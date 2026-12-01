import Matter from 'matter-js'
import { RefObject, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  FactoryLayout,
  FactoryRect,
  DispenserType,
  PHYSICS_TASK_HEIGHT,
  PHYSICS_TASK_WIDTH,
  PhysicsTask,
  TaskDraft,
} from '../types/planner'

const WALL_THICKNESS = 80

const clamp = (value: number, min: number, max: number) =>
  Math.min(Math.max(value, min), max)

const getAlienBeamHeight = (machineHeight: number) => Math.min(210, Math.max(190, machineHeight + 30))

const getCssPixelValue = (element: Element | null, variableName: string, fallback: number) => {
  if (!element) return fallback

  const value = window.getComputedStyle(element).getPropertyValue(variableName).trim()
  const parsed = Number.parseFloat(value)
  return Number.isFinite(parsed) ? parsed : fallback
}

const getCssPercentage = (element: Element | null, variableName: string, fallback: number) => {
  if (!element) return fallback

  const value = window.getComputedStyle(element).getPropertyValue(variableName).trim()
  if (!value.endsWith('%')) return fallback

  const parsed = Number.parseFloat(value)
  return Number.isFinite(parsed) ? parsed : fallback
}

const emptyRect: FactoryRect = {
  left: 0,
  top: 0,
  width: 0,
  height: 0,
}

// The sync loop runs on every animation frame for as long as the app is open. Setting
// a fresh array each frame would rerender the whole app 60 times a second even when the
// factory is empty, which also remounts anything above the planner. Only publish a new
// array when a body has actually moved.
const isSameBlocks = (current: PhysicsTask[], next: PhysicsTask[]) =>
  current.length === next.length &&
  current.every((block, index) => {
    const candidate = next[index]

    return (
      block.id === candidate.id &&
      block.x === candidate.x &&
      block.y === candidate.y &&
      block.angle === candidate.angle &&
      block.isDragging === candidate.isDragging
    )
  })

const createEmptyLayout = (): FactoryLayout => ({
  width: 0,
  height: 0,
  machine: emptyRect,
  conveyor: emptyRect,
})

const createFactoryLayout = (width: number, height: number): FactoryLayout => {
  if (width <= 0 || height <= 0) {
    return createEmptyLayout()
  }

  const machineWidth = clamp(width * 0.24, 230, 360)
  const machineHeight = clamp(height * 0.36, 150, 260)
  const machineTop = clamp(height * 0.06, 18, 42)
  const conveyorWidth = clamp(width * 0.44, 430, 620)
  const conveyorHeight = clamp(height * 0.13, 58, 82)
  const conveyorTop = height - conveyorHeight - 46
  const rightRail = 22

  return {
    width,
    height,
    machine: {
      left: width - machineWidth - rightRail - 2,
      top: machineTop,
      width: machineWidth,
      height: machineHeight,
    },
    conveyor: {
      left: width - conveyorWidth - rightRail,
      top: Math.min(conveyorTop, height - conveyorHeight - 20),
      width: conveyorWidth,
      height: conveyorHeight,
    },
  }
}

const createId = () => {
  if ('crypto' in window && typeof window.crypto.randomUUID === 'function') {
    return window.crypto.randomUUID()
  }

  return `task-${Date.now()}-${Math.round(Math.random() * 100000)}`
}

export type MatterWorldControls = {
  blocks: PhysicsTask[]
  layout: FactoryLayout
  spawnBlock: (draft: TaskDraft, preferredWidth?: number) => string | null
  spawnBlockAtClientPoint: (draft: TaskDraft & { id?: string }, clientX: number, clientY: number) => string | null
  startDrag: (id: string) => void
  moveDrag: (id: string, clientX: number, clientY: number) => void
  releaseToPhysics: (id: string, clientX: number, clientY: number) => void
  removeBlock: (id: string) => void
  clearBlocks: () => void
}

export const useMatterWorld = (
  factoryRef: RefObject<HTMLDivElement | null>,
  isFactoryVisible = true,
  dispenserType: DispenserType = 'cannon',
): MatterWorldControls => {
  const engineRef = useRef<Matter.Engine | null>(null)
  const runnerRef = useRef<Matter.Runner | null>(null)
  const bodiesRef = useRef(new Map<string, Matter.Body>())
  const metadataRef = useRef(new Map<string, Omit<PhysicsTask, 'x' | 'y' | 'angle' | 'isDragging'>>())
  const staticBodiesRef = useRef<Matter.Body[]>([])
  const draggingIdsRef = useRef(new Set<string>())
  const layoutRef = useRef<FactoryLayout>(createEmptyLayout())

  const [layout, setLayout] = useState<FactoryLayout>(createEmptyLayout)
  const [blocks, setBlocks] = useState<PhysicsTask[]>([])

  useEffect(() => {
    if (!isFactoryVisible) return
    const bodies = bodiesRef.current
    const metadata = metadataRef.current
    const draggingIds = draggingIdsRef.current
    const engine = Matter.Engine.create()
    engine.gravity.y = 1
    engine.gravity.scale = 0.00115

    const runner = Matter.Runner.create()
    Matter.Runner.run(runner, engine)

    engineRef.current = engine
    runnerRef.current = runner

    return () => {
      Matter.Runner.stop(runner)
      Matter.World.clear(engine.world, false)
      Matter.Engine.clear(engine)
      engineRef.current = null
      runnerRef.current = null
      staticBodiesRef.current = []
      bodies.clear()
      metadata.clear()
      draggingIds.clear()
    }
  }, [isFactoryVisible])

  useEffect(() => {
    if (!isFactoryVisible) {
      return undefined
    }

    const factoryElement = factoryRef.current

    if (!factoryElement) {
      return undefined
    }

    const updateSize = () => {
      const rect = factoryElement.getBoundingClientRect()
      const nextLayout = createFactoryLayout(rect.width, rect.height)
      layoutRef.current = nextLayout
      setLayout(nextLayout)
    }

    updateSize()

    const observer = new ResizeObserver(updateSize)
    observer.observe(factoryElement)

    return () => observer.disconnect()
  }, [factoryRef, isFactoryVisible])

  useEffect(() => {
    const engine = engineRef.current

    if (!engine || layout.width <= 0 || layout.height <= 0) {
      return
    }

    if (staticBodiesRef.current.length > 0) {
      Matter.Composite.remove(engine.world, staticBodiesRef.current)
    }

    const machineBody = Matter.Bodies.rectangle(
      layout.machine.left + layout.machine.width / 2,
      layout.machine.top + layout.machine.height / 2,
      layout.machine.width,
      layout.machine.height,
      {
        isStatic: true,
        label: 'factory-machine',
        chamfer: { radius: 18 },
      },
    )

    const factoryBounds = factoryRef.current?.getBoundingClientRect()
    const conveyorBelt = factoryRef.current?.querySelector('.conveyor-belt-dispenser') ?? null
    const beltVideoBounds = conveyorBelt?.querySelector('video')?.getBoundingClientRect()
    const beltCollisionInsetLeft = getCssPixelValue(conveyorBelt, '--conveyor-belt-collision-inset-left', 0)
    const beltCollisionInsetRight = getCssPixelValue(conveyorBelt, '--conveyor-belt-collision-inset-right', 0)
    const beltCollisionInsetTop = getCssPixelValue(conveyorBelt, '--conveyor-belt-collision-inset-top', 0)
    const beltCollisionInsetBottom = getCssPixelValue(conveyorBelt, '--conveyor-belt-collision-inset-bottom', 0)
    // Read the rendered video rectangle instead of reproducing its CSS math. This
    // makes the physical body exactly match the visible video after any sizing,
    // positioning, or transform changes made through the tuning variables.
    const beltVisualLeft = beltVideoBounds && factoryBounds ? beltVideoBounds.left - factoryBounds.left : layout.conveyor.left
    const beltVisualTop = beltVideoBounds && factoryBounds ? beltVideoBounds.top - factoryBounds.top : layout.conveyor.top
    const beltVisualWidth = Math.max(8, beltVideoBounds?.width ?? layout.conveyor.width)
    const beltVisualHeight = Math.max(8, beltVideoBounds?.height ?? layout.conveyor.height)
    const beltCollisionLeft = beltVisualLeft + beltCollisionInsetLeft
    const beltCollisionTop = beltVisualTop + beltCollisionInsetTop
    const beltCollisionWidth = Math.max(8, beltVisualWidth - beltCollisionInsetLeft - beltCollisionInsetRight)
    const beltCollisionHeight = Math.max(8, beltVisualHeight - beltCollisionInsetTop - beltCollisionInsetBottom)

    const conveyorBody = Matter.Bodies.rectangle(
      dispenserType === 'conveyor-belt' ? beltCollisionLeft + beltCollisionWidth / 2 : layout.conveyor.left + layout.conveyor.width / 2,
      dispenserType === 'conveyor-belt' ? beltCollisionTop + beltCollisionHeight / 2 : layout.conveyor.top + layout.conveyor.height / 2,
      dispenserType === 'conveyor-belt' ? beltCollisionWidth : layout.conveyor.width,
      dispenserType === 'conveyor-belt' ? beltCollisionHeight : layout.conveyor.height,
      {
        isStatic: true,
        label: dispenserType === 'conveyor-belt' ? 'factory-conveyor-belt' : 'factory-conveyor',
        chamfer: { radius: 8 },
      },
    )

    const walls = [
      Matter.Bodies.rectangle(-WALL_THICKNESS / 2, layout.height / 2, WALL_THICKNESS, layout.height * 2, {
        isStatic: true,
        label: 'left-wall',
      }),
      Matter.Bodies.rectangle(
        layout.width + WALL_THICKNESS / 2,
        layout.height / 2,
        WALL_THICKNESS,
        layout.height * 2,
        {
          isStatic: true,
          label: 'right-wall',
        },
      ),
      Matter.Bodies.rectangle(layout.width / 2, layout.height + WALL_THICKNESS / 2, layout.width * 2, WALL_THICKNESS, {
        isStatic: true,
        label: 'floor',
      }),
    ]

    const staticBodies = dispenserType === 'cannon'
      ? [machineBody, conveyorBody, ...walls]
      : dispenserType === 'conveyor-belt'
        ? [conveyorBody, ...walls]
        : walls
    staticBodiesRef.current = staticBodies
    Matter.Composite.add(engine.world, staticBodies)

    // Rotation and responsive layout changes can make a previously valid
    // physics position fall outside the new factory bounds. Keep every loose
    // block inside the freshly-created walls so it remains visible and can
    // still be dragged after a phone is turned sideways.
    bodiesRef.current.forEach((body, id) => {
      if (draggingIdsRef.current.has(id)) {
        return
      }

      const halfWidth = (body.bounds.max.x - body.bounds.min.x) / 2
      const halfHeight = (body.bounds.max.y - body.bounds.min.y) / 2
      const nextX = clamp(body.position.x, halfWidth + 2, Math.max(halfWidth + 2, layout.width - halfWidth - 2))
      const nextY = clamp(body.position.y, halfHeight + 2, Math.max(halfHeight + 2, layout.height - halfHeight - 2))

      if (nextX !== body.position.x || nextY !== body.position.y) {
        Matter.Body.setPosition(body, { x: nextX, y: nextY })
        Matter.Body.setVelocity(body, { x: 0, y: 0 })
        Matter.Body.setAngularVelocity(body, 0)
      }
    })
  }, [dispenserType, factoryRef, isFactoryVisible, layout])

  useEffect(() => {
    if (!isFactoryVisible) return
    let frameId = 0

    const syncBlocks = () => {
      const nextBlocks: PhysicsTask[] = []

      metadataRef.current.forEach((metadata, id) => {
        const body = bodiesRef.current.get(id)

        if (!body) {
          return
        }

        nextBlocks.push({
          ...metadata,
          x: body.position.x,
          y: body.position.y,
          angle: body.angle,
          isDragging: draggingIdsRef.current.has(id),
        })
      })

      setBlocks((current) => (isSameBlocks(current, nextBlocks) ? current : nextBlocks))
      frameId = window.requestAnimationFrame(syncBlocks)
    }

    frameId = window.requestAnimationFrame(syncBlocks)

    return () => window.cancelAnimationFrame(frameId)
  }, [isFactoryVisible])

  const getClientPointInFactory = useCallback(
    (clientX: number, clientY: number) => {
      const factoryElement = factoryRef.current
      const activeLayout = layoutRef.current

      if (!factoryElement || activeLayout.width <= 0 || activeLayout.height <= 0) {
        return null
      }

      const rect = factoryElement.getBoundingClientRect()

      return {
        x: clientX - rect.left,
        y: clientY - rect.top,
      }
    },
    [factoryRef],
  )

  const spawnBlock = useCallback((draft: TaskDraft, preferredWidth?: number) => {
    const engine = engineRef.current
    const activeLayout = layoutRef.current

    if (!engine || activeLayout.width <= 0 || activeLayout.height <= 0) {
      return null
    }

    const id = createId()
    const conveyorBelt = factoryRef.current?.querySelector('.conveyor-belt-dispenser') ?? null
    const beltEndX = getCssPercentage(conveyorBelt, '--conveyor-belt-block-end-x', 62)
    const beltOffsetX = getCssPixelValue(conveyorBelt, '--conveyor-belt-shell-offset-x', 0)
    const beltOffsetY = getCssPixelValue(conveyorBelt, '--conveyor-belt-shell-offset-y', 0)
    const beltBlockWidth = getCssPixelValue(conveyorBelt, '--conveyor-belt-block-width', PHYSICS_TASK_WIDTH)
    const beltBlockHeight = getCssPixelValue(conveyorBelt, '--conveyor-belt-block-height', PHYSICS_TASK_HEIGHT)
    const beltVideoTop = getCssPercentage(conveyorBelt, '--conveyor-belt-video-top', 0)
    const beltCollisionInsetTop = getCssPixelValue(conveyorBelt, '--conveyor-belt-collision-inset-top', 0)
    const blockWidth = clamp(
      preferredWidth ?? (dispenserType === 'conveyor-belt' ? beltBlockWidth : PHYSICS_TASK_WIDTH),
      dispenserType === 'conveyor-belt' ? 64 : PHYSICS_TASK_WIDTH,
      Math.min(270, activeLayout.width - 32),
    )
    const blockHeight = dispenserType === 'conveyor-belt'
      ? clamp(beltBlockHeight, 24, Math.min(100, activeLayout.height - 16))
      : PHYSICS_TASK_HEIGHT
    const spawnX = clamp(
      dispenserType === 'conveyor-belt'
        ? activeLayout.conveyor.left + activeLayout.conveyor.width * (beltEndX / 100) + beltOffsetX
        : activeLayout.machine.left + activeLayout.machine.width * (dispenserType === 'conveyor' ? 0.2 : dispenserType === 'alien' ? 0.5 : 0.14),
      blockWidth / 2 + 8,
      activeLayout.width - blockWidth / 2 - 8,
    )
    const spawnY =
      dispenserType === 'conveyor'
        ? activeLayout.machine.top + activeLayout.machine.height * 0.84
        : dispenserType === 'conveyor-belt'
          ? activeLayout.conveyor.top + beltOffsetY + activeLayout.conveyor.height * (beltVideoTop / 100) + beltCollisionInsetTop - blockHeight / 2 - 1
        : dispenserType === 'alien'
          ? Math.min(
              activeLayout.machine.top + activeLayout.machine.height * 0.42 + getCssPixelValue(
                factoryRef.current?.querySelector('.alien-dispenser') ?? null,
                '--alien-beam-height',
                getAlienBeamHeight(activeLayout.machine.height),
              ) - PHYSICS_TASK_HEIGHT / 2,
              activeLayout.height - PHYSICS_TASK_HEIGHT / 2 - 8,
            )
        : activeLayout.machine.top + activeLayout.machine.height + PHYSICS_TASK_HEIGHT / 2 + 12
    const body = Matter.Bodies.rectangle(spawnX, spawnY, blockWidth, blockHeight, {
      friction: 0.72,
      frictionAir: 0.025,
      restitution: 0.18,
      density: 0.004,
      label: id,
      chamfer: { radius: 14 },
    })

    Matter.Body.setVelocity(body, {
      x: dispenserType === 'conveyor-belt' ? 0 : (Math.random() - 0.5) * 2.4,
      y: dispenserType === 'conveyor-belt' ? -0.15 : -0.6,
    })
    Matter.Body.setAngularVelocity(body, dispenserType === 'conveyor-belt' ? 0 : (Math.random() - 0.5) * 0.08)

    metadataRef.current.set(id, {
      id,
      activityName: draft.activityName,
      color: draft.color,
      durationMinutes: draft.durationMinutes,
      durationLabel: draft.durationLabel,
      width: blockWidth,
      height: blockHeight,
    })
    bodiesRef.current.set(id, body)
    Matter.Composite.add(engine.world, body)

    return id
  }, [dispenserType, factoryRef])

  const spawnBlockAtClientPoint = useCallback(
    (draft: TaskDraft & { id?: string }, clientX: number, clientY: number) => {
      const engine = engineRef.current
      const activeLayout = layoutRef.current
      const point = getClientPointInFactory(clientX, clientY)

      if (!engine || !point || activeLayout.width <= 0 || activeLayout.height <= 0) {
        return null
      }

      const id = draft.id ?? createId()
      const x = clamp(point.x, PHYSICS_TASK_WIDTH / 2 + 8, activeLayout.width - PHYSICS_TASK_WIDTH / 2 - 8)
      const y = clamp(point.y, PHYSICS_TASK_HEIGHT / 2 + 8, activeLayout.height - PHYSICS_TASK_HEIGHT / 2 - 8)
      const body = Matter.Bodies.rectangle(x, y, PHYSICS_TASK_WIDTH, PHYSICS_TASK_HEIGHT, {
        friction: 0.72,
        frictionAir: 0.025,
        restitution: 0.18,
        density: 0.004,
        label: id,
        chamfer: { radius: 14 },
      })

      Matter.Body.setVelocity(body, {
        x: (Math.random() - 0.5) * 2,
        y: -0.4,
      })
      Matter.Body.setAngularVelocity(body, (Math.random() - 0.5) * 0.06)

      metadataRef.current.set(id, {
        id,
        activityName: draft.activityName,
        color: draft.color,
        durationMinutes: draft.durationMinutes,
        durationLabel: draft.durationLabel,
        width: PHYSICS_TASK_WIDTH,
        height: PHYSICS_TASK_HEIGHT,
      })
      bodiesRef.current.set(id, body)
      Matter.Composite.add(engine.world, body)

      return id
    },
    [getClientPointInFactory],
  )

  const startDrag = useCallback((id: string) => {
    const body = bodiesRef.current.get(id)

    if (!body) {
      return
    }

    draggingIdsRef.current.add(id)
    Matter.Body.setStatic(body, true)
    Matter.Body.setVelocity(body, { x: 0, y: 0 })
    Matter.Body.setAngularVelocity(body, 0)
    Matter.Body.setAngle(body, 0)
  }, [])

  const moveDrag = useCallback(
    (id: string, clientX: number, clientY: number) => {
      const body = bodiesRef.current.get(id)
      const point = getClientPointInFactory(clientX, clientY)

      if (!body || !point) {
        return
      }

      Matter.Body.setPosition(body, point)
      Matter.Body.setVelocity(body, { x: 0, y: 0 })
    },
    [getClientPointInFactory],
  )

  const releaseToPhysics = useCallback(
    (id: string, clientX: number, clientY: number) => {
      const body = bodiesRef.current.get(id)
      const point = getClientPointInFactory(clientX, clientY)
      const activeLayout = layoutRef.current

      if (!body || !point || activeLayout.width <= 0 || activeLayout.height <= 0) {
        return
      }

      const x = clamp(point.x, PHYSICS_TASK_WIDTH / 2 + 8, activeLayout.width - PHYSICS_TASK_WIDTH / 2 - 8)
      const y = clamp(point.y, PHYSICS_TASK_HEIGHT / 2 + 8, activeLayout.height - PHYSICS_TASK_HEIGHT / 2 - 8)

      Matter.Body.setPosition(body, { x, y })
      Matter.Body.setStatic(body, false)
      Matter.Body.setVelocity(body, { x: 0, y: 0 })
      Matter.Body.setAngularVelocity(body, 0)
      draggingIdsRef.current.delete(id)
    },
    [getClientPointInFactory],
  )

  const removeBlock = useCallback((id: string) => {
    const engine = engineRef.current
    const body = bodiesRef.current.get(id)

    if (engine && body) {
      Matter.Composite.remove(engine.world, body)
    }

    draggingIdsRef.current.delete(id)
    bodiesRef.current.delete(id)
    metadataRef.current.delete(id)
    setBlocks((current) => current.filter((block) => block.id !== id))
  }, [])

  const clearBlocks = useCallback(() => {
    const engine = engineRef.current
    if (engine) bodiesRef.current.forEach((body) => Matter.Composite.remove(engine.world, body))
    draggingIdsRef.current.clear()
    bodiesRef.current.clear()
    metadataRef.current.clear()
    setBlocks([])
  }, [])

  return useMemo(
    () => ({
      blocks,
      layout,
      spawnBlock,
      spawnBlockAtClientPoint,
      startDrag,
      moveDrag,
      releaseToPhysics,
      removeBlock,
      clearBlocks,
    }),
    [
      blocks,
      layout,
      moveDrag,
      releaseToPhysics,
      removeBlock,
      clearBlocks,
      spawnBlock,
      spawnBlockAtClientPoint,
      startDrag,
    ],
  )
}

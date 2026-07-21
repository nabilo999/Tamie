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

const emptyRect: FactoryRect = {
  left: 0,
  top: 0,
  width: 0,
  height: 0,
}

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
      bodiesRef.current.clear()
      metadataRef.current.clear()
      draggingIdsRef.current.clear()
    }
  }, [])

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

    const conveyorBody = Matter.Bodies.rectangle(
      layout.conveyor.left + layout.conveyor.width / 2,
      layout.conveyor.top + layout.conveyor.height / 2,
      layout.conveyor.width,
      layout.conveyor.height,
      {
        isStatic: true,
        label: 'factory-conveyor',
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

    const staticBodies = dispenserType === 'cannon' ? [machineBody, conveyorBody, ...walls] : walls
    staticBodiesRef.current = staticBodies
    Matter.Composite.add(engine.world, staticBodies)
  }, [dispenserType, layout])

  useEffect(() => {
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

      setBlocks(nextBlocks)
      frameId = window.requestAnimationFrame(syncBlocks)
    }

    frameId = window.requestAnimationFrame(syncBlocks)

    return () => window.cancelAnimationFrame(frameId)
  }, [])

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

    const blockWidth = clamp(preferredWidth ?? PHYSICS_TASK_WIDTH, PHYSICS_TASK_WIDTH, Math.min(270, activeLayout.width - 32))
    const id = createId()
    const spawnX = clamp(
      activeLayout.machine.left + activeLayout.machine.width * (dispenserType === 'conveyor' ? 0.2 : dispenserType === 'alien' ? 0.5 : 0.14),
      blockWidth / 2 + 8,
      activeLayout.width - blockWidth / 2 - 8,
    )
    const spawnY =
      dispenserType === 'conveyor'
        ? activeLayout.machine.top + activeLayout.machine.height * 0.84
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
    const body = Matter.Bodies.rectangle(spawnX, spawnY, blockWidth, PHYSICS_TASK_HEIGHT, {
      friction: 0.72,
      frictionAir: 0.025,
      restitution: 0.18,
      density: 0.004,
      label: id,
      chamfer: { radius: 14 },
    })

    Matter.Body.setVelocity(body, {
      x: (Math.random() - 0.5) * 2.4,
      y: -0.6,
    })
    Matter.Body.setAngularVelocity(body, (Math.random() - 0.5) * 0.08)

    metadataRef.current.set(id, {
      id,
      activityName: draft.activityName,
      color: draft.color,
      durationMinutes: draft.durationMinutes,
      durationLabel: draft.durationLabel,
      width: blockWidth,
      height: PHYSICS_TASK_HEIGHT,
    })
    bodiesRef.current.set(id, body)
    Matter.Composite.add(engine.world, body)

    return id
  }, [dispenserType])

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

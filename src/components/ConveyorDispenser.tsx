import { useEffect, useRef, useState } from 'react'
import conveyorArm from '../assets/landing/conveyor_arm.png'
import loopRail from '../assets/loop_rail.png'
import { FactoryRect, PHYSICS_TASK_HEIGHT, PHYSICS_TASK_WIDTH, TaskDraft } from '../types/planner'
import { getBlockTextColor } from '../utils/blockColor'

export const CONVEYOR_RELEASE_PROGRESS = 0.38

type ConveyorDispenserProps = {
  rect: FactoryRect
  isActive: boolean
  draft: TaskDraft | null
}

const getCssNumber = (styles: CSSStyleDeclaration, name: string, fallback: number) => {
  const value = Number.parseFloat(styles.getPropertyValue(name))
  return Number.isFinite(value) ? value : fallback
}

const getCssDurationMs = (styles: CSSStyleDeclaration) => {
  const value = styles.getPropertyValue('--conveyor-run-duration').trim()
  const match = value.match(/^(\d*\.?\d+)(ms|s)$/)
  return match ? Number(match[1]) * (match[2] === 's' ? 1000 : 1) : 2200
}

export function ConveyorDispenser({ rect, isActive, draft }: ConveyorDispenserProps) {
  const rootRef = useRef<HTMLDivElement | null>(null)
  const pathRef = useRef<SVGPathElement | null>(null)
  const carrierRef = useRef<HTMLDivElement | null>(null)
  const heldBlockRef = useRef<HTMLDivElement | null>(null)
  const [pathData, setPathData] = useState('M 120 68 H 20 C -6 68 -6 8 20 8 H 120')
  const [isCarrying, setIsCarrying] = useState(false)

  useEffect(() => {
    if (!isActive || !draft || !rootRef.current || !pathRef.current || !carrierRef.current) {
      setIsCarrying(false)
      return undefined
    }

    const styles = window.getComputedStyle(rootRef.current)
    const startX = getCssNumber(styles, '--conveyor-path-start-x', 120)
    const turnX = getCssNumber(styles, '--conveyor-path-turn-x', 20)
    const outerX = getCssNumber(styles, '--conveyor-path-outer-x', -6)
    const lowerY = getCssNumber(styles, '--conveyor-path-lower-y', 68)
    const upperY = getCssNumber(styles, '--conveyor-path-upper-y', 8)
    const nextPath = `M ${startX} ${lowerY} H ${turnX} C ${outerX} ${lowerY} ${outerX} ${upperY} ${turnX} ${upperY} H ${startX}`

    setPathData(nextPath)
    const path = pathRef.current
    path.setAttribute('d', nextPath)
    const length = path.getTotalLength()
    const durationMs = getCssDurationMs(styles)
    const startedAt = performance.now()
    let frameId = 0
    let hasReleased = false

    setIsCarrying(true)

    const moveArm = (now: number) => {
      const progress = Math.min((now - startedAt) / durationMs, 1)
      const point = path.getPointAtLength(length * progress)
      const carrier = carrierRef.current

      if (carrier) {
        carrier.style.left = `${point.x}%`
        carrier.style.top = `${point.y}%`

        const arm = carrier.querySelector('img')
        const heldBlock = heldBlockRef.current
        const root = rootRef.current

        if (arm && heldBlock && root) {
          const armRect = arm.getBoundingClientRect()
          const rootRect = root.getBoundingClientRect()

          heldBlock.style.left = `${armRect.left - rootRect.left + armRect.width / 2}px`
          heldBlock.style.top = `${armRect.top - rootRect.top + armRect.height * 0.82}px`
        }
      }

      if (!hasReleased && progress >= CONVEYOR_RELEASE_PROGRESS) {
        hasReleased = true
        setIsCarrying(false)
      }

      if (progress < 1) frameId = window.requestAnimationFrame(moveArm)
    }

    frameId = window.requestAnimationFrame(moveArm)
    return () => window.cancelAnimationFrame(frameId)
  }, [draft, isActive])

  return (
    <div
      ref={rootRef}
      className="conveyor-dispenser absolute"
      style={{ left: rect.left, top: rect.top, width: rect.width, height: rect.height }}
      aria-hidden="true"
    >
      <img className="conveyor-dispenser-rail" src={loopRail} alt="" />
      <div className="conveyor-dispenser-motion-layer">
        <svg className="conveyor-dispenser-motion-guide" viewBox="0 0 100 100" preserveAspectRatio="none">
          <path ref={pathRef} d={pathData} />
        </svg>
        {isActive && draft ? (
          <div ref={carrierRef} className="conveyor-dispenser-carrier">
            <img className="conveyor-dispenser-arm" src={conveyorArm} alt="" />
          </div>
        ) : null}
      </div>
      {isActive && draft && isCarrying ? (
        <div
          ref={heldBlockRef}
          className="conveyor-dispenser-block"
          style={{
            backgroundColor: draft.color,
            color: getBlockTextColor(draft.color),
            width: PHYSICS_TASK_WIDTH,
            height: PHYSICS_TASK_HEIGHT,
          }}
        >
          {draft.activityName}
        </div>
      ) : null}
    </div>
  )
}

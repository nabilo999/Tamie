import type { CSSProperties } from 'react'
import alienShip from '../assets/alien_ship.png'
import shipBeam from '../assets/ship_beam.png'
import { FactoryRect, PHYSICS_TASK_HEIGHT, PHYSICS_TASK_WIDTH, TaskDraft } from '../types/planner'
import { getBlockTextColor } from '../utils/blockColor'

export const ALIEN_DISPENSER_RUN_DURATION_MS = 2700

type AlienDispenserProps = {
  rect: FactoryRect
  isActive: boolean
  draft: TaskDraft | null
}

export function AlienDispenser({ rect, isActive, draft }: AlienDispenserProps) {
  const beamHeight = Math.min(210, Math.max(190, rect.height + 30))

  return (
    <div
      className="alien-dispenser absolute"
      style={{
        left: rect.left,
        top: rect.top,
        width: rect.width,
        height: rect.height,
        // The stylesheet can override --alien-beam-height. This is only the
        // responsive default for the current factory size.
        '--alien-beam-height-auto': `${beamHeight}px`,
      } as CSSProperties}
      aria-hidden="true"
    >
      <div className="alien-dispenser-arrival">
        <div className="alien-dispenser-craft">
          <img className="alien-dispenser-ship" src={alienShip} alt="" />
          {isActive && draft ? (
            <>
              <img className="alien-dispenser-beam" src={shipBeam} alt="" />
              <div
                className="alien-dispenser-block"
                style={{
                  backgroundColor: draft.color,
                  color: getBlockTextColor(draft.color),
                  width: PHYSICS_TASK_WIDTH,
                  height: PHYSICS_TASK_HEIGHT,
                }}
              >
                {draft.activityName}
              </div>
            </>
          ) : null}
        </div>
      </div>
    </div>
  )
}

import { RefObject } from 'react'
import { MatterWorldControls } from '../hooks/useMatterWorld'
import { PhysicsTask, ScheduleSnap } from '../types/planner'
import { TaskBlock } from './TaskBlock'

type PhysicsCanvasProps = {
  blocks: PhysicsTask[]
  scheduleGridRef: RefObject<HTMLDivElement | null>
  physics: Pick<
    MatterWorldControls,
    'startDrag' | 'moveDrag' | 'releaseToPhysics' | 'removeBlock'
  >
  onScheduleBlock: (block: PhysicsTask, snap: ScheduleSnap) => boolean
}

export function PhysicsCanvas({
  blocks,
  scheduleGridRef,
  physics,
  onScheduleBlock,
}: PhysicsCanvasProps) {
  return (
    <div className="pointer-events-none absolute inset-0 overflow-visible" data-testid="physics-canvas">
      {blocks.map((block) => (
        <TaskBlock
          key={block.id}
          block={block}
          scheduleGridRef={scheduleGridRef}
          physics={physics}
          onScheduleBlock={onScheduleBlock}
        />
      ))}
    </div>
  )
}

import { RefObject } from 'react'
import { MatterWorldControls } from '../hooks/useMatterWorld'
import { PhysicsTask, ScheduleSnap } from '../types/planner'
import { TaskBlock } from './TaskBlock'

type PhysicsCanvasProps = {
  blocks: PhysicsTask[]
  scheduleGridRef: RefObject<HTMLDivElement | null>
  trashRef: RefObject<HTMLDivElement | null>
  physics: Pick<
    MatterWorldControls,
    'startDrag' | 'moveDrag' | 'releaseToPhysics' | 'removeBlock'
  >
  onScheduleBlock: (block: PhysicsTask, snap: ScheduleSnap) => boolean
  onTrashProximityChange: (isNearTrash: boolean) => void
}

export function PhysicsCanvas({
  blocks,
  scheduleGridRef,
  trashRef,
  physics,
  onScheduleBlock,
  onTrashProximityChange,
}: PhysicsCanvasProps) {
  return (
    <div className="pointer-events-none absolute inset-0 overflow-visible" data-testid="physics-canvas">
      {blocks.map((block) => (
        <TaskBlock
          key={block.id}
          block={block}
          scheduleGridRef={scheduleGridRef}
          trashRef={trashRef}
          physics={physics}
          onScheduleBlock={onScheduleBlock}
          onTrashProximityChange={onTrashProximityChange}
        />
      ))}
    </div>
  )
}

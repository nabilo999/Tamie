import { CSSProperties, RefObject } from 'react'
import { MatterWorldControls } from '../hooks/useMatterWorld'
import { useDragAndSnap } from '../hooks/useDragAndSnap'
import { PhysicsTask, PlannerViewConfig, ScheduleSnap } from '../types/planner'
import { getBlockTextColor } from '../utils/blockColor'

type TaskBlockProps = {
  block: PhysicsTask
  scheduleGridRef: RefObject<HTMLDivElement | null>
  trashRef: RefObject<HTMLDivElement | null>
  physics: Pick<
    MatterWorldControls,
    'startDrag' | 'moveDrag' | 'releaseToPhysics' | 'removeBlock'
  >
  onScheduleBlock: (block: PhysicsTask, snap: ScheduleSnap) => boolean
  onTrashProximityChange: (isNearTrash: boolean) => void
  plannerConfig?: PlannerViewConfig
}

export function TaskBlock({
  block,
  scheduleGridRef,
  trashRef,
  physics,
  onScheduleBlock,
  onTrashProximityChange,
  plannerConfig,
}: TaskBlockProps) {
  const { bind, visualStyle, isDragging, isSnapping } = useDragAndSnap({
    block,
    scheduleGridRef,
    trashRef,
    startDrag: physics.startDrag,
    moveDrag: physics.moveDrag,
    releaseToPhysics: physics.releaseToPhysics,
    removeBlock: physics.removeBlock,
    onScheduleBlock,
    onTrashProximityChange,
    plannerConfig,
  })

  const physicsStyle: CSSProperties = {
    position: 'absolute',
    left: block.x - block.width / 2,
    top: block.y - block.height / 2,
    width: block.width,
    height: block.height,
    transform: `rotate(${block.angle}rad)`,
  }

  return (
    <button
      type="button"
      className="task-block pointer-events-auto flex select-none items-center justify-center rounded-lg px-3 text-sm font-bold text-white shadow-sm outline-none transition hover:scale-[1.03] focus-visible:ring-4 focus-visible:ring-sky-200"
      style={{
        ...(visualStyle ?? physicsStyle),
        backgroundColor: block.color,
        color: getBlockTextColor(block.color),
        opacity: isSnapping ? 0.98 : 1,
      }}
      data-dragging={isDragging}
      data-testid="task-block"
      aria-label={`Drag ${block.activityName}`}
      {...bind}
    >
      <span className="task-block-label max-w-full truncate">{block.activityName}</span>
    </button>
  )
}

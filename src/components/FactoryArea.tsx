import { RefObject } from 'react'
import { MatterWorldControls } from '../hooks/useMatterWorld'
import { PhysicsTask, PlannerViewConfig, ScheduleSnap } from '../types/planner'
import { ConveyorSprite } from './ConveyorSprite'
import { MachineSprite } from './MachineSprite'
import { PhysicsCanvas } from './PhysicsCanvas'

type FactoryAreaProps = {
  factoryRef: RefObject<HTMLDivElement | null>
  scheduleGridRef: RefObject<HTMLDivElement | null>
  trashRef: RefObject<HTMLDivElement | null>
  physics: MatterWorldControls
  machineActive: boolean
  onScheduleBlock: (block: PhysicsTask, snap: ScheduleSnap) => boolean
  onTrashProximityChange: (isNearTrash: boolean) => void
  plannerConfig?: PlannerViewConfig
}

export function FactoryArea({
  factoryRef,
  scheduleGridRef,
  trashRef,
  physics,
  machineActive,
  onScheduleBlock,
  onTrashProximityChange,
  plannerConfig,
}: FactoryAreaProps) {
  return (
    <section
      ref={factoryRef}
      className="pointer-events-none relative h-full min-h-[300px] overflow-hidden bg-transparent"
      data-testid="factory-area"
    >
      <div className="factory-backdrop absolute inset-0" />

      {physics.layout.width > 0 ? (
        <>
          <MachineSprite rect={physics.layout.machine} isActive={machineActive} />
          <ConveyorSprite rect={physics.layout.conveyor} />
        </>
      ) : null}

      <PhysicsCanvas
        blocks={physics.blocks}
        scheduleGridRef={scheduleGridRef}
        trashRef={trashRef}
        physics={physics}
        onScheduleBlock={onScheduleBlock}
            onTrashProximityChange={onTrashProximityChange}
            plannerConfig={plannerConfig}
      />
    </section>
  )
}

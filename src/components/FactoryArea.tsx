import { RefObject } from 'react'
import { MatterWorldControls } from '../hooks/useMatterWorld'
import { DispenserType, PhysicsTask, PlannerViewConfig, ScheduleSnap, TaskDraft } from '../types/planner'
import { ConveyorDispenser } from './ConveyorDispenser'
import { ConveyorBeltDispenser } from './ConveyorBeltDispenser'
import { AlienDispenser } from './AlienDispenser'
import { ConveyorSprite } from './ConveyorSprite'
import { MachineSprite } from './MachineSprite'
import { PhysicsCanvas } from './PhysicsCanvas'

type FactoryAreaProps = {
  factoryRef: RefObject<HTMLDivElement | null>
  scheduleGridRef: RefObject<HTMLDivElement | null>
  trashRef: RefObject<HTMLDivElement | null>
  physics: MatterWorldControls
  machineActive: boolean
  dispenserType: DispenserType
  manufacturingDraft: TaskDraft | null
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
  dispenserType,
  manufacturingDraft,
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
          {dispenserType === 'cannon' ? (
            <>
              <MachineSprite rect={physics.layout.machine} isActive={machineActive} />
              <ConveyorSprite rect={physics.layout.conveyor} />
            </>
          ) : dispenserType === 'conveyor' ? (
            <ConveyorDispenser
              rect={physics.layout.machine}
              isActive={machineActive}
              draft={manufacturingDraft}
            />
          ) : dispenserType === 'conveyor-belt' ? (
            <ConveyorBeltDispenser
              rect={physics.layout.conveyor}
              isActive={machineActive}
              draft={manufacturingDraft}
            />
          ) : (
            <AlienDispenser
              rect={physics.layout.machine}
              isActive={machineActive}
              draft={manufacturingDraft}
            />
          )}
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

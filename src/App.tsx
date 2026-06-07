import { useCallback, useEffect, useRef, useState } from 'react'
import { BlockBuilder } from './components/BlockBuilder'
import { FactoryArea } from './components/FactoryArea'
import { WeeklySchedule } from './components/WeeklySchedule'
import { useMatterWorld } from './hooks/useMatterWorld'
import {
  PhysicsTask,
  ScheduledEvent,
  ScheduleSnap,
  TaskDraft,
} from './types/planner'

function App() {
  const scheduleGridRef = useRef<HTMLDivElement | null>(null)
  const factoryRef = useRef<HTMLDivElement | null>(null)
  const manufactureTimersRef = useRef<number[]>([])
  const physics = useMatterWorld(factoryRef)

  const [scheduledEvents, setScheduledEvents] = useState<ScheduledEvent[]>([])
  const [machineActive, setMachineActive] = useState(false)
  const [isManufacturing, setIsManufacturing] = useState(false)
  const isDraggingPhysicsBlock = physics.blocks.some((block) => block.isDragging)

  useEffect(
    () => () => {
      manufactureTimersRef.current.forEach((timerId) => window.clearTimeout(timerId))
    },
    [],
  )

  const handleCreateBlock = useCallback(
    (draft: TaskDraft) => {
      setMachineActive(true)
      setIsManufacturing(true)

      const spawnTimer = window.setTimeout(() => {
        physics.spawnBlock(draft)
      }, 500)

      const settleTimer = window.setTimeout(() => {
        setMachineActive(false)
        setIsManufacturing(false)
      }, 760)

      manufactureTimersRef.current.push(spawnTimer, settleTimer)
    },
    [physics],
  )

  const handleScheduleBlock = useCallback((block: PhysicsTask, snap: ScheduleSnap) => {
    setScheduledEvents((current) => [
      ...current,
      {
        id: block.id,
        activityName: block.activityName,
        color: block.color,
        durationMinutes: block.durationMinutes,
        durationLabel: block.durationLabel,
        dayIndex: snap.dayIndex,
        hourIndex: snap.hourIndex,
        startMinute: snap.startMinute,
      },
    ])
  }, [])

  const handleMoveScheduledEvent = useCallback((eventId: string, snap: ScheduleSnap) => {
    setScheduledEvents((current) =>
      current.map((event) =>
        event.id === eventId
          ? {
              ...event,
              dayIndex: snap.dayIndex,
              hourIndex: snap.hourIndex,
              startMinute: snap.startMinute,
            }
          : event,
      ),
    )
  }, [])

  const handleReturnEventToPhysics = useCallback(
    (event: ScheduledEvent, clientX: number, clientY: number) => {
      const blockId = physics.spawnBlockAtClientPoint(event, clientX, clientY)

      if (!blockId) {
        return
      }

      setScheduledEvents((current) => current.filter((scheduledEvent) => scheduledEvent.id !== event.id))
    },
    [physics],
  )

  return (
    <main className="h-screen w-screen overflow-auto bg-[#fff0e4] text-planner-ink lg:overflow-hidden">
      <div className="flex min-h-full flex-col gap-4 p-3 lg:relative lg:block lg:h-full lg:p-0">
        <div className="min-h-[620px] lg:absolute lg:left-0 lg:top-0 lg:z-20 lg:h-[66%] lg:min-h-0 lg:w-[68.5%]">
          <WeeklySchedule
            events={scheduledEvents}
            scheduleGridRef={scheduleGridRef}
            onMoveEvent={handleMoveScheduledEvent}
            onReturnEventToPhysics={handleReturnEventToPhysics}
          />
        </div>
        <div className="min-h-[250px] lg:absolute lg:right-0 lg:top-0 lg:z-30 lg:h-[32%] lg:min-h-0 lg:w-[31.1%]">
          <BlockBuilder isManufacturing={isManufacturing} onCreateBlock={handleCreateBlock} />
        </div>
        <div
          className={`pointer-events-none min-h-[420px] lg:absolute lg:bottom-0 lg:left-0 lg:h-[68%] lg:min-h-0 lg:w-full ${
            isDraggingPhysicsBlock ? 'lg:z-40' : 'lg:z-10'
          }`}
        >
          <FactoryArea
            factoryRef={factoryRef}
            scheduleGridRef={scheduleGridRef}
            physics={physics}
            machineActive={machineActive}
            onScheduleBlock={handleScheduleBlock}
          />
        </div>
      </div>
    </main>
  )
}

export default App

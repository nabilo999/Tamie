import { FactoryRect } from '../types/planner'

type ConveyorSpriteProps = {
  rect: FactoryRect
}

export function ConveyorSprite({ rect }: ConveyorSpriteProps) {
  return (
    <div
      className="conveyor-sprite absolute"
      style={{
        left: rect.left,
        top: rect.top,
        width: rect.width,
        height: rect.height,
      }}
      aria-hidden="true"
    >
      {/* TODO: Replace with conveyor sprite-like sheet animation */}
      <div className="absolute left-[6%] top-[58%] h-[84%] w-[80%] rounded-b-md bg-[#d0c5b2] shadow-[0_16px_20px_rgba(119,91,67,0.18)]" />
      <div className="absolute inset-x-0 top-0 h-full rounded-full bg-[#7e8882] shadow-[0_12px_20px_rgba(78,70,61,0.22)]">
        <div className="absolute inset-[8px] overflow-hidden rounded-full bg-[#39474a]">
          <div className="conveyor-stripes h-full w-full" />
        </div>
        <div className="absolute left-[2.5%] top-1/2 h-[82%] w-[12%] -translate-y-1/2 rounded-full border-[5px] border-[#e8decf] bg-[#526164]" />
        {[27, 46, 65, 84].map((left) => (
          <div
            key={left}
            className="absolute top-1/2 h-[44%] w-[8%] -translate-y-1/2 rounded-full bg-[#a2aaa5] shadow-inner"
            style={{ left: `${left}%` }}
          >
            <div className="absolute left-1/2 top-1/2 h-[22%] w-[22%] -translate-x-1/2 -translate-y-1/2 rounded-full bg-[#67706d]" />
          </div>
        ))}
        <div className="absolute right-[7%] top-1/2 flex -translate-y-1/2 gap-2">
          <div className="gear h-10 w-10 rounded-full bg-[#f2d49b]" />
          <div className="gear h-10 w-10 rounded-full bg-[#f2d49b]" />
        </div>
      </div>
    </div>
  )
}

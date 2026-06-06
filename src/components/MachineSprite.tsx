import { FactoryRect } from '../types/planner'

type MachineSpriteProps = {
  rect: FactoryRect
  isActive: boolean
}

export function MachineSprite({ rect, isActive }: MachineSpriteProps) {
  return (
    <div
      className={`machine-sprite absolute ${isActive ? 'animate-machine-shake' : ''}`}
      style={{
        left: rect.left,
        top: rect.top,
        width: rect.width,
        height: rect.height,
      }}
      aria-hidden="true"
    >
      {/* TODO: Replace with machine sprite-like sheet animation */}
      <div className="relative h-full w-full">
        <div className="absolute bottom-[17%] left-[3%] h-[68%] w-[88%] rounded-bl-[18px] rounded-br-[30px] rounded-tl-[76px] rounded-tr-[82px] bg-[#ff8d70] shadow-[0_18px_28px_rgba(157,92,60,0.22)]" />
        <div className="absolute bottom-[17%] left-[3%] h-[26%] w-[88%] rounded-b-[28px] bg-[#f5795e]" />
        <div className="absolute bottom-[17%] left-[3%] h-[13%] w-[22%] rounded-br-[26px] bg-[#d66950]/45" />
        <div className="absolute bottom-[17%] left-[43%] h-[13%] w-[45%] rounded-bl-[18px] bg-[#d66950]/30" />
        <div className="absolute bottom-[29%] left-0 h-[12%] w-[9%] rounded-l-md bg-[#db6a50] shadow-inner" />
        <div className="absolute bottom-[31%] left-[1%] h-[4%] w-[4%] rounded-full bg-[#9f5b46]/55" />
        <div className="absolute bottom-0 left-[31%] h-[18%] w-[38%] rounded-t-sm bg-gradient-to-r from-[#9da19c] via-[#c6c4b8] to-[#8e948f]" />
        <div className="absolute bottom-[-4%] left-[29%] h-[6%] w-[42%] rounded-sm bg-[#8f9690] shadow-[0_4px_8px_rgba(79,75,67,0.22)]" />
        <div className="absolute bottom-[19%] right-0 h-[29%] w-[18%] bg-[#fff0e4]" />
      </div>
    </div>
  )
}

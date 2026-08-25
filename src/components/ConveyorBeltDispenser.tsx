import { useEffect, useRef, useState } from 'react'
import conveyorBeltVideo from '../assets/conveyor_belt.webm'
import { FactoryRect, TaskDraft } from '../types/planner'
import { getBlockTextColor } from '../utils/blockColor'

type ConveyorBeltDispenserProps = {
  rect: FactoryRect
  isActive: boolean
  draft: TaskDraft | null
}

const getCssNumber = (element: Element, name: string, fallback: number) => {
  const value = Number.parseFloat(window.getComputedStyle(element).getPropertyValue(name))
  return Number.isFinite(value) ? value : fallback
}

export function ConveyorBeltDispenser({ rect, isActive, draft }: ConveyorBeltDispenserProps) {
  const rootRef = useRef<HTMLDivElement | null>(null)
  const videoRef = useRef<HTMLVideoElement | null>(null)
  const [isMoving, setIsMoving] = useState(false)

  useEffect(() => {
    const video = videoRef.current
    const root = rootRef.current

    if (!video || !root) return undefined

    const resetVideo = () => {
      video.pause()
      try {
        video.currentTime = 0
      } catch {
        // The browser can reject seeking until metadata has loaded; onLoadedData retries it.
      }
    }

    if (!isActive || !draft) {
      setIsMoving(false)
      resetVideo()
      return undefined
    }

    resetVideo()
    video.playbackRate = Math.max(0.1, getCssNumber(root, '--conveyor-belt-video-playback-rate', 1))
    void video.play().catch(() => {
      // Muted playback normally succeeds. The block animation still completes if a browser blocks it.
    })

    // Wait for the initial offscreen position to paint before enabling the CSS transition.
    const frameId = window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => setIsMoving(true))
    })

    return () => {
      window.cancelAnimationFrame(frameId)
    }
  }, [draft, isActive])

  return (
    <div
      ref={rootRef}
      className="conveyor-belt-dispenser absolute"
      style={{ left: rect.left, top: rect.top, width: rect.width, height: rect.height }}
      aria-hidden="true"
    >
      <video
        ref={videoRef}
        className="conveyor-belt-dispenser-video"
        src={conveyorBeltVideo}
        muted
        playsInline
        preload="auto"
        onLoadedData={(event) => {
          if (!isActive) {
            event.currentTarget.pause()
            event.currentTarget.currentTime = 0
          }
        }}
      />
      {isActive && draft ? (
        <div
          className={`conveyor-belt-dispenser-block ${isMoving ? 'conveyor-belt-dispenser-block-moving' : ''}`}
          style={{
            backgroundColor: draft.color,
            color: getBlockTextColor(draft.color),
          }}
        >
          {draft.activityName}
        </div>
      ) : null}
    </div>
  )
}

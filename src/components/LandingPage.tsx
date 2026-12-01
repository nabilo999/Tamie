import type { CSSProperties } from 'react'
import { useRef, useState } from 'react'
import alienShip from '../assets/alien_ship.png'
import dontClickAlien from '../assets/dont_click_alien.png'
import chain from '../assets/landing/chain.png'
import handPart from '../assets/landing/hand_part.png'
import tamieLogo from '../assets/landing/Tamie_logo.png'
import rail from '../assets/landing/rail.png'
import topPartArm from '../assets/landing/top_part_arm.png'

type LandingPageProps = {
  onAction: (action: string) => void
  alienUnlocked: boolean
  onAlienUnlock: () => Promise<boolean>
  onAlienReset: () => void
}

type ConveyorBlock = {
  label: string
  color: string
  swayDelay: string
}

type ConveyorItem = ConveyorBlock & { hasSaucer: boolean }

type ActionCard = {
  label: string
  color: string
  placement: string
  rotate: string
  delay: string
}

// Edit this catalog to add, remove, or rename the activities shown on the landing conveyor.
// The conveyor shuffles this catalog into a full belt, so an arm keeps its block until it
// travels off screen and the entire catalog is shown before the belt loops.
export const LANDING_CONVEYOR_BLOCKS: ConveyorBlock[] = [
  { label: 'Gym', color: '#58c870', swayDelay: '-0.6s' },
  { label: 'Study', color: '#ffae26', swayDelay: '-1.8s' },
  { label: 'Office', color: '#3d9ff2', swayDelay: '-1.1s' },
  { label: 'Morning routine', color: '#f28b75', swayDelay: '-2.4s' },
  { label: 'Night routine', color: '#7566c9', swayDelay: '-0.2s' },
  { label: 'Skin routine', color: '#ef89b0', swayDelay: '-1.5s' },
  { label: 'Breakfast', color: '#f6b63e', swayDelay: '-2.2s' },
  { label: 'Lunch', color: '#ff8d4b', swayDelay: '-0.9s' },
  { label: 'Dinner', color: '#df695b', swayDelay: '-1.3s' },
  { label: 'Meal prep', color: '#d89639', swayDelay: '-2.7s' },
  { label: 'Walk', color: '#4ebf8a', swayDelay: '-0.4s' },
  { label: 'Run', color: '#48a7d4', swayDelay: '-1.9s' },
  { label: 'Yoga', color: '#a873d0', swayDelay: '-2.5s' },
  { label: 'Stretch', color: '#59c9bf', swayDelay: '-0.7s' },
  { label: 'Meditate', color: '#7e94d8', swayDelay: '-1.6s' },
  { label: 'Read', color: '#c9814d', swayDelay: '-2.1s' },
  { label: 'Journal', color: '#b67a9d', swayDelay: '-0.3s' },
  { label: 'Deep work', color: '#4b92cf', swayDelay: '-1.4s' },
  { label: 'Emails', color: '#6b9ad0', swayDelay: '-2.6s' },
  { label: 'Team meeting', color: '#5d80cd', swayDelay: '-0.8s' },
  { label: 'Class', color: '#8164c5', swayDelay: '-1.7s' },
  { label: 'Homework', color: '#e79a3e', swayDelay: '-2.3s' },
  { label: 'Practice', color: '#dc7c99', swayDelay: '-0.5s' },
  { label: 'Creative time', color: '#bd6cce', swayDelay: '-1.2s' },
  { label: 'Side project', color: '#35a8a2', swayDelay: '-2.8s' },
  { label: 'Plan tomorrow', color: '#6c78b9', swayDelay: '-1s' },
  { label: 'Clean up', color: '#55bba0', swayDelay: '-2s' },
  { label: 'Laundry', color: '#70aee7', swayDelay: '-0.1s' },
  { label: 'Groceries', color: '#80b84f', swayDelay: '-1.6s' },
  { label: 'Commute', color: '#6e9bc9', swayDelay: '-2.4s' },
  { label: 'Call family', color: '#e37285', swayDelay: '-0.6s' },
  { label: 'Friends', color: '#d865a3', swayDelay: '-1.8s' },
  { label: 'Date night', color: '#d84f70', swayDelay: '-2.2s' },
  { label: 'Pet care', color: '#be8b54', swayDelay: '-0.9s' },
  { label: 'School drop-off', color: '#e69348', swayDelay: '-1.3s' },
  { label: 'Budget check', color: '#5d9e98', swayDelay: '-2.7s' },
  { label: 'Wind down', color: '#8872bd', swayDelay: '-0.4s' },
  { label: 'Sleep', color: '#4b69a9', swayDelay: '-1.9s' },
  // A few intentionally odd blocks for people who notice the conveyor closely.
  { label: 'Aliens', color: '#65c94d', swayDelay: '-2.5s' },
  { label: 'Find a portal', color: '#44b9a1', swayDelay: '-0.7s' },
  { label: 'Touch grass', color: '#52b95d', swayDelay: '-1.5s' },
  { label: 'Do not panic', color: '#e36e9b', swayDelay: '-2.1s' },
]

const CONVEYOR_SLOTS = 4

// Per-block probability. Change to 0.05 for the intended 5% chance.
export const LANDING_ALIEN_UNLOCK_CHANCE = 0.05

const shuffle = <T,>(items: T[]) => {
  const shuffled = [...items]
  for (let index = shuffled.length - 1; index > 0; index -= 1) {
    const randomIndex = Math.floor(Math.random() * (index + 1))
    ;[shuffled[index], shuffled[randomIndex]] = [shuffled[randomIndex], shuffled[index]]
  }
  return shuffled
}

const createConveyorLanes = (alienUnlocked: boolean) => {
  const items: ConveyorItem[] = shuffle(LANDING_CONVEYOR_BLOCKS).map(block => ({
    ...block, hasSaucer: !alienUnlocked && Math.random() < LANDING_ALIEN_UNLOCK_CHANCE,
  }))

  return items.reduce<ConveyorItem[][]>((lanes, block, index) => {
    const laneIndex = Math.floor(index / CONVEYOR_SLOTS)
    if (!lanes[laneIndex]) lanes[laneIndex] = []
    lanes[laneIndex].push(block)
    return lanes
  }, [])
}

const actionCards: ActionCard[] = [
  {
    label: 'Add a One-Time Event',
    color: '#ff8616',
    placement: 'landing-action--add-event',
    rotate: '-4deg',
    delay: '-1.1s',
  },
  {
    label: 'Create a New Schedule',
    color: '#ff665f',
    placement: 'landing-action--new-schedule',
    rotate: '0deg',
    delay: '-0.3s',
  },
  {
    label: 'Create a Template',
    color: '#9271d9',
    placement: 'landing-action--template',
    rotate: '1deg',
    delay: '-1.7s',
  },
  {
    label: 'Create an Itinerary',
    color: '#18b8b5',
    placement: 'landing-action--itinerary',
    rotate: '5deg',
    delay: '-2.1s',
  },
  {
    label: 'View Schedules',
    color: '#168fe8',
    placement: 'landing-action--view-schedules',
    rotate: '-3deg',
    delay: '-1.6s',
  },
  {
    label: 'Community Designs',
    color: '#e85b9f',
    placement: 'landing-action--community',
    rotate: '2deg',
    delay: '-0.7s',
  },
  {
    label: 'Settings',
    color: '#df3f73',
    placement: 'landing-action--settings',
    rotate: '6deg',
    delay: '-2.5s',
  },
  {
    label: 'Shells',
    color: '#ffb31b',
    placement: 'landing-action--shells',
    rotate: '0deg',
    delay: '-1.9s',
  },
  {
    label: 'My Profile',
    color: '#4fc36d',
    placement: 'landing-action--profile',
    rotate: '-1deg',
    delay: '-1.4s',
  },
]

const conveyorStyle = (block: ConveyorItem): CSSProperties =>
  ({ '--landing-sway-delay': block.swayDelay }) as CSSProperties

const actionStyle = (action: ActionCard): CSSProperties =>
  ({
    '--landing-card-color': action.color,
    '--landing-card-rotate': action.rotate,
    '--landing-card-delay': action.delay,
  }) as CSSProperties

export function LandingPage({ onAction, alienUnlocked, onAlienUnlock, onAlienReset }: LandingPageProps) {
  const [notice, setNotice] = useState('')
  const [alienUnlockNotice, setAlienUnlockNotice] = useState(false)
  const [conveyorLanes] = useState(() => createConveyorLanes(alienUnlocked))
  const [summonedBlock, setSummonedBlock] = useState<string | null>(null)
  const [naturalSaucers, setNaturalSaucers] = useState(true)
  const conveyor = useRef<HTMLElement>(null)

  const unlockAlien = async () => {
    if (!await onAlienUnlock()) return
    setSummonedBlock(null)
    setNaturalSaucers(false)
    setAlienUnlockNotice(true)
  }

  const summonAlien = () => {
    if (!conveyor.current) return
    const bounds = conveyor.current.getBoundingClientRect()
    const targetX = bounds.left + bounds.width * 0.65
    let nearestDistance = Infinity
    let nearestBlock: string | null = null
    for (const arm of conveyor.current.querySelectorAll<HTMLElement>('[data-conveyor-block]')) {
      const rect = arm.getBoundingClientRect()
      const distance = Math.abs(rect.left + rect.width / 2 - targetX)
      if (distance < nearestDistance) {
        nearestDistance = distance
        nearestBlock = arm.dataset.conveyorBlock ?? null
      }
    }
    setSummonedBlock(nearestBlock)
  }

  const handleAction = (action: ActionCard) => {
    onAction(action.label)
  }

  return (
    <main className="landing-page">
      <section ref={conveyor} className="landing-conveyor" aria-label="Overhead conveyor">
        <div className="landing-rail-wrap">
          <img className="landing-rail landing-rail--left" src={rail} alt="" />
          <img className="landing-rail landing-rail--right" src={rail} alt="" />
        </div>
        <div
          className="landing-conveyor-track"
          style={{ animationDuration: `${conveyorLanes.length * 23}s` }}
        >
          {[...conveyorLanes, ...conveyorLanes].map((lane, laneIndex) => (
            <div className="landing-conveyor-lane" key={laneIndex}>
              {lane.map(block => (
                <div className="landing-conveyor-unit" key={block.label} data-conveyor-block={block.label}>
                  <img className="landing-conveyor-top" src={topPartArm} alt="" />
                  <div className="landing-conveyor-sway" style={conveyorStyle(block)}>
                    <img className="landing-conveyor-chain" src={chain} alt="" />
                    {block.label === summonedBlock || (naturalSaucers && !alienUnlocked && block.hasSaucer) ? (
                      <button className="landing-conveyor-alien" type="button" onClick={unlockAlien} aria-label="Mysterious alien saucer">
                        <img src={dontClickAlien} alt="Don't click me alien saucer" />
                      </button>
                    ) : (
                      <div className="landing-conveyor-block" style={{ backgroundColor: block.color }}>
                        {block.label}
                      </div>
                    )}
                    <img className="landing-conveyor-hand" src={handPart} alt="" />
                  </div>
                </div>
              ))}
            </div>
          ))}
        </div>
      </section>

      <div className="landing-accent landing-accent--left" aria-hidden="true" />
      <div className="landing-accent landing-accent--right" aria-hidden="true" />

      <section className="landing-content" aria-labelledby="landing-title">
        <header className="landing-brand">
          <img className="landing-logo" src={tamieLogo} alt="Tamie robot mascot" />
          <h1 id="landing-title" aria-label="Tamie">
            T<button className="landing-title-letter" type="button" aria-label="Show the conveyor saucer" onClick={summonAlien}>a</button>m<button className="landing-title-letter" type="button" aria-label="Remove your alien shell" onClick={onAlienReset}>i</button>e
          </h1>
          <p>rebuild your time, block by block.</p>
        </header>

        <nav className="landing-actions" aria-label="Tamie actions">
          {actionCards.map((action) => (
            <button
              className={`landing-action ${action.placement}`}
              key={action.label}
              type="button"
              style={actionStyle(action)}
              onClick={() => handleAction(action)}
            >
              <span>{action.label}</span>
            </button>
          ))}
        </nav>
      </section>

      {notice ? (
        <div className="landing-notice" role="status">
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice('')} aria-label="Dismiss coming soon message">
            &times;
          </button>
        </div>
      ) : null}
      {alienUnlockNotice ? (
        <div className="landing-alien-unlock" role="dialog" aria-modal="true" aria-labelledby="alien-unlock-title">
          <section>
            <button type="button" onClick={() => setAlienUnlockNotice(false)} aria-label="Close unlock message">×</button>
            <img src={alienShip} alt="Alien saucer" />
            <h2 id="alien-unlock-title">Alien saucer unlocked!</h2>
            <p>It is now waiting for you in Shells.</p>
            <button type="button" onClick={() => setAlienUnlockNotice(false)}>Nice</button>
          </section>
        </div>
      ) : null}
    </main>
  )
}

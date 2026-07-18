import type { CSSProperties } from 'react'
import { useState } from 'react'
import chain from '../assets/landing/chain.png'
import handPart from '../assets/landing/hand_part.png'
import tamieLogo from '../assets/landing/Tamie_logo.png'
import rail from '../assets/landing/rail.png'
import topPartArm from '../assets/landing/top_part_arm.png'

type LandingPageProps = {
  onCreateSchedule: () => void
}

type ConveyorBlock = {
  label: string
  color: string
  swayDelay: string
}

type ActionCard = {
  label: string
  color: string
  placement: string
  rotate: string
  delay: string
  primary?: boolean
}

const conveyorBlocks: ConveyorBlock[] = [
  { label: 'Gym', color: '#58c870', swayDelay: '-0.6s' },
  { label: 'Study', color: '#ffae26', swayDelay: '-1.8s' },
  { label: 'Office', color: '#3d9ff2', swayDelay: '-1.1s' },
  { label: 'Hello!', color: '#9a78dc', swayDelay: '-2.4s' },
]

const actionCards: ActionCard[] = [
  {
    label: 'Add a One-Time Event',
    color: '#ffae32',
    placement: 'landing-action--add-event',
    rotate: '-6deg',
    delay: '-1.1s',
  },
  {
    label: 'Create a New Schedule',
    color: '#ff7163',
    placement: 'landing-action--new-schedule',
    rotate: '-1.5deg',
    delay: '-0.3s',
    primary: true,
  },
  {
    label: 'Create a Template',
    color: '#9b80d9',
    placement: 'landing-action--template',
    rotate: '6deg',
    delay: '-1.7s',
  },
  {
    label: 'Search in Community',
    color: '#3f9ee7',
    placement: 'landing-action--search',
    rotate: '-7deg',
    delay: '-2.1s',
  },
  {
    label: 'Community Designs',
    color: '#ef6fa8',
    placement: 'landing-action--community',
    rotate: '-3deg',
    delay: '-0.7s',
  },
  {
    label: 'My Profile',
    color: '#57bd6a',
    placement: 'landing-action--profile',
    rotate: '8deg',
    delay: '-1.4s',
  },
  {
    label: 'Settings',
    color: '#ff7060',
    placement: 'landing-action--settings',
    rotate: '7deg',
    delay: '-2.5s',
  },
]

const conveyorStyle = (block: ConveyorBlock): CSSProperties =>
  ({ '--landing-sway-delay': block.swayDelay }) as CSSProperties

const actionStyle = (action: ActionCard): CSSProperties =>
  ({
    '--landing-card-color': action.color,
    '--landing-card-rotate': action.rotate,
    '--landing-card-delay': action.delay,
  }) as CSSProperties

export function LandingPage({ onCreateSchedule }: LandingPageProps) {
  const [notice, setNotice] = useState('')

  const handleAction = (action: ActionCard) => {
    if (action.primary) {
      onCreateSchedule()
      return
    }

    setNotice(`${action.label} is coming soon.`)
  }

  return (
    <main className="landing-page">
      <section className="landing-conveyor" aria-hidden="true">
        <img className="landing-rail" src={rail} alt="" />
        <div className="landing-conveyor-track">
          {[0, 1].map((lane) => (
            <div className="landing-conveyor-lane" key={lane}>
              {conveyorBlocks.map((block) => (
                <div className="landing-conveyor-unit" key={`${lane}-${block.label}`}>
                  <img className="landing-conveyor-top" src={topPartArm} alt="" />
                  <div className="landing-conveyor-sway" style={conveyorStyle(block)}>
                    <img className="landing-conveyor-chain" src={chain} alt="" />
                    <div className="landing-conveyor-block" style={{ backgroundColor: block.color }}>
                      {block.label}
                    </div>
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
          <h1 id="landing-title">Tamie</h1>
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
    </main>
  )
}

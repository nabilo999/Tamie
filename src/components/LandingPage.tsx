import type { CSSProperties } from 'react'
import { useState } from 'react'
import chain from '../assets/landing/chain.png'
import handPart from '../assets/landing/hand_part.png'
import tamieLogo from '../assets/landing/Tamie_logo.png'
import rail from '../assets/landing/rail.png'
import topPartArm from '../assets/landing/top_part_arm.png'

type LandingPageProps = {
  onAction: (action: string) => void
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

const conveyorStyle = (block: ConveyorBlock): CSSProperties =>
  ({ '--landing-sway-delay': block.swayDelay }) as CSSProperties

const actionStyle = (action: ActionCard): CSSProperties =>
  ({
    '--landing-card-color': action.color,
    '--landing-card-rotate': action.rotate,
    '--landing-card-delay': action.delay,
  }) as CSSProperties

export function LandingPage({ onAction }: LandingPageProps) {
  const [notice, setNotice] = useState('')

  const handleAction = (action: ActionCard) => {
    if (['Create a New Schedule', 'Create an Itinerary', 'Add a One-Time Event', 'View Schedules'].includes(action.label)) {
      onAction(action.label)
    } else {
      setNotice(`${action.label} is coming soon.`)
    }
  }

  return (
    <main className="landing-page">
      <section className="landing-conveyor" aria-hidden="true">
        <div className="landing-rail-wrap">
          <img className="landing-rail landing-rail--left" src={rail} alt="" />
          <img className="landing-rail landing-rail--right" src={rail} alt="" />
        </div>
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

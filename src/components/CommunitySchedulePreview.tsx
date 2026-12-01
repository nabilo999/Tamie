import { memo } from 'react'
import type { CommunityDesign } from '../lib/communityDesigns'
import { DAYS, formatHour, HOUR_COUNT, START_HOUR } from '../types/planner'

const hourLines = Array.from({ length: HOUR_COUNT + 1 }, (_, index) => START_HOUR + index)

export const CommunitySchedulePreview = memo(function CommunitySchedulePreview({ design }: { design: CommunityDesign }) {
  return (
    <div className="community-preview" style={{ backgroundColor: design.tint }}
      role="img" aria-label={`Weekly preview of ${design.title}, ${design.events.length} scheduled blocks`}>
      <div className="community-preview-sheet" aria-hidden="true">
        <div className="community-preview-days">
          {DAYS.map(day => <span key={day}>{day.slice(0, 3)}</span>)}
        </div>
        <div className="community-preview-grid">
          {hourLines.map(hour => (
            <div key={hour} className="community-preview-hour" style={{ top: `${(hour - START_HOUR) / HOUR_COUNT * 100}%` }}>
              {(hour - START_HOUR) % 2 === 0 && <span>{formatHour(hour)}</span>}
            </div>
          ))}
          {DAYS.map((day, index) => <div key={day} className="community-preview-day" style={{ left: `${index / DAYS.length * 100}%` }} />)}
          {design.events.map(event => (
            <span key={`${event.dayIndex}-${event.startMinute}`} className="community-preview-event"
              style={{
                left: `calc(${event.dayIndex / DAYS.length * 100}% + 1px)`,
                width: `calc(${100 / DAYS.length}% - 2px)`,
                top: `${(event.startMinute / 60 - START_HOUR) / HOUR_COUNT * 100}%`,
                height: `${event.durationMinutes / (60 * HOUR_COUNT) * 100}%`,
                backgroundColor: event.color,
              }}>{event.activityName}</span>
          ))}
        </div>
      </div>
    </div>
  )
})

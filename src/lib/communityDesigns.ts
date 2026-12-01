import { formatDurationLabel, START_HOUR, type ScheduledEvent } from '../types/planner'

type CommunityBlock = Omit<ScheduledEvent, 'id'>

export type CommunityDesign = {
  // Older accounts store the original design title in likes and saved templates.
  key: string
  title: string
  creator: string
  description: string
  likes: number
  tint: string
  events: CommunityBlock[]
}

const weekdays = [0, 1, 2, 3, 4]
const mwf = [0, 2, 4]
const tth = [1, 3]

function minutes(time: string) {
  const [hours, mins] = time.split(':').map(Number)
  return hours * 60 + mins
}

function block(days: number[], start: string, end: string, activityName: string, color: string): CommunityBlock[] {
  const startMinute = minutes(start)
  const durationMinutes = minutes(end) - startMinute
  return days.map(dayIndex => ({
    activityName, color, dayIndex, startMinute, durationMinutes,
    durationLabel: formatDurationLabel(durationMinutes),
    hourIndex: Math.floor(startMinute / 60) - START_HOUR,
  }))
}

const denim = '#82aed3', lavender = '#ae98cd', sage = '#91bd9e'
const apricot = '#f1b477', rose = '#e6a1ab', gold = '#e7c76f'

export const communityDesigns: CommunityDesign[] = [
  {
    key: 'Deep work rhythm', title: 'The nine-to-five', creator: 'Noah Okafor', likes: 421, tint: '#e3edf4',
    description: 'A full workweek with lunch away from the desk, a Friday handoff, and three evenings at the gym.',
    events: [
      ...block(weekdays, '09:00', '09:30', 'Inbox & priorities', lavender),
      ...block(weekdays, '09:30', '12:00', 'Project work', denim),
      ...block(weekdays, '12:00', '13:00', 'Lunch & a walk', sage),
      ...block(mwf, '13:00', '14:30', 'Team & client meetings', apricot),
      ...block(tth, '13:00', '14:30', 'Design review', rose),
      ...block(weekdays, '14:30', '16:30', 'Build & test', denim),
      ...block([0, 1, 2, 3], '16:30', '17:00', 'Send updates', lavender),
      ...block([4], '16:30', '17:00', 'Friday handoff', gold),
      ...block(mwf, '18:00', '19:00', 'Gym with a friend', sage),
      ...block([3], '18:30', '20:00', 'Dinner club', rose),
    ],
  },
  {
    key: 'The calm morning', title: 'The writing room', creator: 'Maya Chen', likes: 268, tint: '#f3e7da',
    description: 'Take a short story from a Monday scene sketch to a Friday read-aloud, with mornings reserved for the page.',
    events: [
      ...block(weekdays, '08:30', '09:00', 'Notebook warm-up', gold),
      ...block([0], '09:00', '11:30', 'Sketch the opening scene', apricot),
      ...block([1], '09:00', '11:30', 'Draft the first act', apricot),
      ...block([2], '09:00', '11:30', 'Write the turning point', apricot),
      ...block([3], '09:00', '11:30', 'Draft the ending', apricot),
      ...block([4], '09:00', '11:30', 'Revise the full story', rose),
      ...block(weekdays, '11:30', '12:00', 'Walk & record ideas', sage),
      ...block([0, 2], '13:00', '14:30', 'Research & fact-check', denim),
      ...block(tth, '14:00', '15:30', 'Line edit yesterday’s pages', lavender),
      ...block([3], '18:00', '19:30', 'Writing circle', rose),
      ...block([4], '14:00', '15:00', 'Read aloud & mark cuts', lavender),
      ...block([5], '10:00', '11:30', 'Bookshop reading hour', sage),
    ],
  },
  {
    key: 'Balanced week', title: 'The lifting log', creator: 'Lena Park', likes: 347, tint: '#e3efe5',
    description: 'Squats on Monday, presses on Tuesday, rows on Thursday, and deadlifts on Friday. Take the weekend outdoors.',
    events: [
      ...block([0, 1, 3, 4], '17:30', '17:45', 'Dynamic warm-up', gold),
      ...block([0], '17:45', '18:15', 'Legs · squats & lunges', sage),
      ...block([0], '18:15', '18:45', 'Legs · curls & calf raises', sage),
      ...block([1], '17:45', '18:15', 'Push · bench & overhead press', apricot),
      ...block([1], '18:15', '18:45', 'Push · lateral raises & triceps', apricot),
      ...block([2], '12:00', '12:45', 'Easy ride & mobility', denim),
      ...block([3], '17:45', '18:15', 'Pull · rows & pulldowns', lavender),
      ...block([3], '18:15', '18:45', 'Pull · face pulls & curls', lavender),
      ...block([4], '17:45', '18:15', 'Legs · deadlifts & step-ups', sage),
      ...block([4], '18:15', '18:45', 'Core · carries & side planks', rose),
      ...block([0, 1, 3, 4], '18:45', '19:00', 'Cool down & log lifts', denim),
      ...block([5], '09:30', '11:00', 'Trail walk with friends', sage),
      ...block([6], '16:00', '16:30', 'Rest day · plan next week', gold),
    ],
  },
  {
    key: 'Exam season map', title: 'Between lectures', creator: 'Samira Ali', likes: 189, tint: '#ede7f3',
    description: 'A campus week with calculus, a biology lab, office hours, and a Sunday reset before the next round of classes.',
    events: [
      ...block(mwf, '09:00', '10:00', 'Calculus lecture', denim),
      ...block(mwf, '10:30', '11:30', 'Literature seminar', lavender),
      ...block(tth, '09:30', '11:00', 'Biology lecture', sage),
      ...block(weekdays, '12:00', '13:00', 'Lunch on the quad', gold),
      ...block([0, 4], '13:00', '14:30', 'Calculus problem set', denim),
      ...block([1], '13:00', '16:00', 'Biology lab', sage),
      ...block([2], '14:00', '15:00', 'Professor’s office hours', rose),
      ...block([3], '13:00', '15:00', 'Draft the lit essay', lavender),
      ...block([0, 3], '16:00', '17:30', 'Campus café shift', apricot),
      ...block([2], '18:00', '19:00', 'Study group', gold),
      ...block([4], '18:00', '20:00', 'Board game club', rose),
      ...block([6], '15:00', '16:30', 'Write up lab results', sage),
      ...block([6], '16:30', '17:00', 'Pack bag & check deadlines', apricot),
    ],
  },
]

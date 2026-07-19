import { FormEvent, useState } from 'react'
import {
  formatDurationLabel,
  isValidDuration,
  parseDurationInput,
  TaskDraft,
} from '../types/planner'

type BlockBuilderProps = {
  isManufacturing: boolean
  onCreateBlock: (draft: TaskDraft) => void
  maxDurationMinutes?: number
}

export function BlockBuilder({ isManufacturing, onCreateBlock, maxDurationMinutes }: BlockBuilderProps) {
  const [activityName, setActivityName] = useState('')
  const [durationValue, setDurationValue] = useState('1')
  const [color, setColor] = useState('#ff8a66')
  const [error, setError] = useState('')

  const colorOptions = ['#ffaaa9', '#ffb16c', '#f6d66d', '#7bc79a', '#76c7dc', '#a99adf']

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()

    const formData = new FormData(event.currentTarget)
    const trimmedName = String(formData.get('activityName') ?? '').trim()
    const submittedDuration = String(formData.get('duration') ?? '').trim()
    const durationMinutes = parseDurationInput(submittedDuration)

    if (!trimmedName) {
      setError('Activity name is required.')
      return
    }

    if (!isValidDuration(durationMinutes) || (maxDurationMinutes !== undefined && durationMinutes > maxDurationMinutes)) {
      setError(`Use a duration from 10m to ${maxDurationMinutes ? formatDurationLabel(maxDurationMinutes) : '14h'}.`)
      return
    }

    setError('')
    onCreateBlock({
      activityName: trimmedName,
      color,
      durationMinutes,
      durationLabel: formatDurationLabel(durationMinutes),
    })
    setActivityName('')
  }

  return (
    <section className="h-full rounded-[10px] border border-[#f2dac8] bg-[#fff5ea]/90 px-8 py-4 shadow-[0_0_18px_rgba(127,84,45,0.09)] backdrop-blur">
      <form className="flex h-full flex-col gap-3" onSubmit={handleSubmit}>
        <h2 className="shrink-0 text-center text-[22px] font-extrabold leading-tight text-[#3f3c3b]">
          Builder Box
        </h2>

        <label className="grid shrink-0 grid-cols-[82px_minmax(0,1fr)] items-center gap-4 text-sm font-bold text-[#68615c]">
          Activity
          <input
            className="h-9 rounded-md border border-[#edd8c7] bg-white/70 px-3 text-sm font-semibold text-[#4b4541] outline-none transition placeholder:text-[#c7b8aa] focus:border-[#ffb08d] focus:bg-white focus:ring-4 focus:ring-[#ffd9c8]"
            name="activityName"
            value={activityName}
            placeholder="e.g., Read"
            onChange={(event) => setActivityName(event.target.value)}
          />
        </label>

        <label className="grid shrink-0 grid-cols-[82px_minmax(0,1fr)] items-center gap-4 text-sm font-bold text-[#68615c]">
          Duration
          <span className="flex h-9 items-center overflow-hidden rounded-md border border-[#edd8c7] bg-white/70 focus-within:border-[#ffb08d] focus-within:ring-4 focus-within:ring-[#ffd9c8]">
            <input
              className="min-w-0 flex-1 bg-transparent px-3 text-sm font-semibold text-[#4b4541] outline-none"
              name="duration"
              value={durationValue}
              placeholder="1:30"
              onChange={(event) => setDurationValue(event.target.value)}
              aria-label="Duration"
            />
            <span className="whitespace-nowrap px-3 text-xs font-extrabold text-[#8f7c6f]">hour(s)</span>
          </span>
        </label>

        <div className="grid shrink-0 grid-cols-[82px_minmax(0,1fr)] items-center gap-4 text-sm font-bold text-[#68615c]">
          <span>Color</span>
          <div className="flex items-center justify-between gap-2">
            {colorOptions.map((option) => (
              <button
                key={option}
                type="button"
                className="h-7 w-7 rounded-full border-2 border-white shadow-[0_2px_5px_rgba(116,71,44,0.18)] transition hover:scale-110 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#ffd9c8]"
                style={{
                  backgroundColor: option,
                  boxShadow:
                    color === option
                      ? '0 0 0 2px #6d5e55, 0 2px 5px rgba(116, 71, 44, 0.18)'
                      : undefined,
                }}
                aria-label={`Select ${option} color`}
                aria-pressed={color === option}
                onClick={() => setColor(option)}
              />
            ))}
          </div>
        </div>

        {error ? <p className="text-sm font-medium text-rose-500">{error}</p> : null}

        <button
          type="submit"
          disabled={isManufacturing}
          className="mt-auto h-9 shrink-0 rounded-md bg-[#ff8767] px-4 text-sm font-extrabold uppercase tracking-[0.08em] text-white shadow-[0_4px_10px_rgba(236,104,73,0.28)] transition hover:-translate-y-0.5 hover:bg-[#ff7655] disabled:cursor-not-allowed disabled:opacity-60 disabled:hover:translate-y-0"
        >
          Create Block
        </button>
      </form>
    </section>
  )
}

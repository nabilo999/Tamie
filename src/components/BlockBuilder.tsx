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
  const [color, setColor] = useState('#ff665f')
  const [error, setError] = useState('')

  const colorOptions = ['#ff665f', '#ffb31b', '#4fc36d', '#168fe8', '#e85b9f', '#9271d9']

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
    <section className="h-full rounded-2xl border border-[#ece4da] bg-[#fffdf9]/95 px-5 py-3 shadow-[0_8px_24px_rgba(51,65,85,0.08)] backdrop-blur">
      <form className="flex h-full flex-col gap-2" onSubmit={handleSubmit}>
        <h2 className="shrink-0 text-center text-base font-semibold leading-tight tracking-tight text-slate-700">
          Create a block
        </h2>

        <label className="grid shrink-0 grid-cols-[64px_minmax(0,1fr)] items-center gap-3 text-xs font-medium text-slate-500">
          Activity
          <input
            className="h-8 rounded-lg border border-slate-200 bg-slate-50/70 px-3 text-sm font-medium text-slate-700 outline-none transition placeholder:text-slate-400 focus:border-[#ff9a7c] focus:bg-white focus:ring-4 focus:ring-[#ffe3da]"
            name="activityName"
            value={activityName}
            placeholder="e.g., Read"
            onChange={(event) => setActivityName(event.target.value)}
          />
        </label>

        <label className="grid shrink-0 grid-cols-[64px_minmax(0,1fr)] items-center gap-3 text-xs font-medium text-slate-500">
          Duration
          <span className="flex h-8 items-center overflow-hidden rounded-lg border border-slate-200 bg-slate-50/70 focus-within:border-[#ff9a7c] focus-within:ring-4 focus-within:ring-[#ffe3da]">
            <input
              className="min-w-0 flex-1 bg-transparent px-3 text-sm font-medium text-slate-700 outline-none"
              name="duration"
              value={durationValue}
              placeholder="1:30"
              onChange={(event) => setDurationValue(event.target.value)}
              aria-label="Duration"
            />
            <span className="whitespace-nowrap px-3 text-[10px] font-semibold text-slate-400">hour(s)</span>
          </span>
        </label>

        <div className="grid shrink-0 grid-cols-[64px_minmax(0,1fr)] items-center gap-3 text-xs font-medium text-slate-500">
          <span>Color</span>
          <div className="flex items-center justify-between gap-2">
            {colorOptions.map((option) => (
              <button
                key={option}
                type="button"
                className="h-6 w-6 rounded-full border-2 border-white shadow-[0_2px_5px_rgba(116,71,44,0.14)] transition hover:scale-110 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#ffe3da]"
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
            <label
              className="relative grid h-6 w-6 cursor-pointer place-items-center overflow-hidden rounded-full border-2 border-dashed border-slate-300 bg-white text-sm font-semibold text-slate-500 transition hover:scale-110 hover:border-[#ff9a7c] hover:text-[#e16e55] focus-within:ring-4 focus-within:ring-[#ffe3da]"
              title="Choose a custom color"
            >
              <input
                className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                type="color"
                value={color}
                aria-label="Choose a custom block color"
                onChange={(event) => setColor(event.target.value)}
              />
              <span aria-hidden="true">+</span>
            </label>
          </div>
        </div>

        {error ? <p className="text-sm font-medium text-rose-500">{error}</p> : null}

        <button
          type="submit"
          disabled={isManufacturing}
          className="create-block-button mt-auto h-8 shrink-0 px-4 text-xs font-semibold transition hover:-translate-y-0.5 disabled:cursor-not-allowed disabled:opacity-60 disabled:hover:translate-y-0"
        >
          Create Block
        </button>
      </form>
    </section>
  )
}

import { useState } from 'react'
import { SavedSchedule } from '../types/planner'

type DocumentKind = 'schedule' | 'template'

type PendingAction =
  | { type: 'rename'; item: SavedSchedule; kind: DocumentKind }
  | { type: 'delete'; item: SavedSchedule; kind: DocumentKind }
  | null

type ScheduleLibraryPageProps = {
  schedules: SavedSchedule[]
  templates: SavedSchedule[]
  onHome: () => void
  onOpen: (item: SavedSchedule) => string | void
  onRename: (item: SavedSchedule, kind: DocumentKind, name: string) => Promise<void>
  onDelete: (item: SavedSchedule, kind: DocumentKind) => Promise<void>
  onShare: (item: SavedSchedule, kind: DocumentKind) => Promise<void>
}

// The card and section components stay at module scope on purpose. Declaring them
// inside ScheduleLibraryPage gives them a new function identity on every render,
// which makes React remount the cards instead of reconciling them. The app rerenders
// continuously while the physics world runs, so remounted buttons were detached
// between pointerdown and pointerup and their click handlers never fired.
type CardActions = {
  onOpen: (item: SavedSchedule) => string | void
  onShare: (item: SavedSchedule, kind: DocumentKind) => Promise<void>
  onError: (message: string) => void
  onPendingAction: (action: NonNullable<PendingAction>) => void
}

const kindLabel = (kind: DocumentKind) => (kind === 'template' ? 'Template' : 'Schedule')

function DocumentCard({ item, kind, actions }: { item: SavedSchedule; kind: DocumentKind; actions: CardActions }) {
  return (
    <article className="rounded-[20px] border border-[#f0d8c5] bg-[#fffaf0] p-5 shadow-[0_8px_22px_rgba(101,65,43,0.11)]">
      <p className={`text-xs font-extrabold uppercase tracking-wide ${kind === 'template' ? 'text-[#7658bb]' : 'text-[#a66b55]'}`}>
        {kind === 'template' ? 'Reusable template' : item.config.mode === 'itinerary' ? 'Itinerary' : 'Weekly plan'}
      </p>
      <h2 className="mt-1 text-xl font-extrabold text-[#3f3c3b]">{item.name}</h2>
      <p className="mt-1 text-sm font-semibold text-[#75645a]">{item.events.length} blocks · Saved {new Date(item.savedAt).toLocaleDateString()}</p>
      <div className="mt-5 flex flex-wrap gap-2">
        <button type="button" data-testid={`library-open-${item.id}`} className="rounded-lg bg-[#ff8a70] px-3 py-2 text-sm font-extrabold text-white" onClick={() => {
          const reason = actions.onOpen(item)
          if (reason) actions.onError(reason)
        }}>Open</button>
        <button type="button" data-testid={`library-share-${item.id}`} className="rounded-lg bg-[#e8f0ff] px-3 py-2 text-sm font-extrabold text-[#3d6eae]" onClick={() => void actions.onShare(item, kind)}>Share</button>
        <button type="button" data-testid={`library-rename-${item.id}`} className="rounded-lg bg-[#f8dfd0] px-3 py-2 text-sm font-extrabold text-[#5b514b]" onClick={() => { actions.onError(''); actions.onPendingAction({ type: 'rename', item, kind }) }}>Rename</button>
        <button type="button" data-testid={`library-delete-${item.id}`} className="rounded-lg px-2 py-2 text-sm font-bold text-[#a34c43]" onClick={() => { actions.onError(''); actions.onPendingAction({ type: 'delete', item, kind }) }}>Delete</button>
      </div>
    </article>
  )
}

function DocumentSection({ title, kind, items, actions }: { title: string; kind: DocumentKind; items: SavedSchedule[]; actions: CardActions }) {
  return (
    <section>
      <div className={`flex items-center justify-between border-b-2 pb-3 ${kind === 'template' ? 'border-[#d9c5ef]' : 'border-[#ebc9b3]'}`}>
        <h1 className={`text-xl font-extrabold ${kind === 'template' ? 'text-[#644b83]' : 'text-[#3f3c3b]'}`}>{title}</h1>
        <span className="text-sm font-bold text-[#a66b55]">{items.length}</span>
      </div>
      {items.length ? <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{items.map((item) => <DocumentCard key={item.id} item={item} kind={kind} actions={actions} />)}</div> : <div className="mt-4 rounded-[20px] border border-dashed border-[#e6c8b3] bg-[#fffaf0]/70 p-8 text-center font-semibold text-[#766358]">No {kind === 'template' ? 'templates' : 'saved schedules'} yet.</div>}
    </section>
  )
}

export function ScheduleLibraryPage({
  schedules,
  templates,
  onHome,
  onOpen,
  onRename,
  onDelete,
  onShare,
}: ScheduleLibraryPageProps) {
  const [pendingAction, setPendingAction] = useState<PendingAction>(null)
  const [isSaving, setIsSaving] = useState(false)
  const [error, setError] = useState('')

  const closeDialog = () => {
    if (isSaving) return
    setError('')
    setPendingAction(null)
  }

  const runRename = async (rawName: string) => {
    if (!pendingAction || pendingAction.type !== 'rename') return
    const name = rawName.trim()
    if (!name) {
      setError('Give this item a name.')
      return
    }
    try {
      setIsSaving(true)
      await onRename(pendingAction.item, pendingAction.kind, name)
      setPendingAction(null)
      setError('')
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to rename this item.')
    } finally {
      setIsSaving(false)
    }
  }

  const runDelete = async () => {
    if (!pendingAction || pendingAction.type !== 'delete') return
    try {
      setIsSaving(true)
      await onDelete(pendingAction.item, pendingAction.kind)
      setPendingAction(null)
      setError('')
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to delete this item.')
    } finally {
      setIsSaving(false)
    }
  }

  const cardActions: CardActions = {
    onOpen,
    onShare,
    onError: setError,
    onPendingAction: setPendingAction,
  }

  return (
    <main className="min-h-screen bg-[#fff0e4] p-5 text-[#3f3c3b]" data-testid="schedule-library-page">
      <header className="mx-auto flex max-w-5xl items-center justify-between gap-4">
        <div><p className="text-sm font-bold text-[#a66b55]">Tamie library</p><h1 className="text-3xl font-extrabold">Your schedules & templates</h1></div>
        <button type="button" className="rounded-xl bg-white px-4 py-2 font-bold shadow-sm" onClick={onHome}>Home</button>
      </header>
      <div className="mx-auto mt-8 grid max-w-5xl gap-8">
        {error && !pendingAction ? <p className="rounded-lg bg-[#ffe2d7] px-3 py-2 text-sm font-bold text-[#9a4a39]" role="alert">{error}</p> : null}
        <DocumentSection title="Schedules" kind="schedule" items={schedules} actions={cardActions} />
        <DocumentSection title="Templates" kind="template" items={templates} actions={cardActions} />
      </div>

      {pendingAction ? <div className="fixed inset-0 z-[200] grid place-items-center bg-[#3f3028]/40 p-4" role="dialog" aria-modal="true" aria-labelledby="library-dialog-title">
        <section className="w-full max-w-sm rounded-[20px] border border-[#f0d4bd] bg-[#fff8ee] p-6 shadow-[0_24px_64px_rgba(76,49,33,.25)]">
          {pendingAction.type === 'rename' ? <form onSubmit={(event) => { event.preventDefault(); void runRename(String(new FormData(event.currentTarget).get('name') ?? '')) }}>
            <h2 id="library-dialog-title" className="text-xl font-extrabold">Rename {kindLabel(pendingAction.kind).toLowerCase()}</h2>
            <input autoFocus required name="name" defaultValue={pendingAction.item.name} className="mt-4 w-full rounded-lg border border-[#edd8c7] bg-white px-3 py-2" />
            {error ? <p className="mt-3 rounded-lg bg-[#ffe2d7] px-3 py-2 text-sm font-bold text-[#9a4a39]">{error}</p> : null}
            <div className="mt-5 flex justify-end gap-2"><button type="button" disabled={isSaving} className="rounded-lg bg-[#f7e5da] px-3 py-2 text-sm font-bold disabled:opacity-60" onClick={closeDialog}>Cancel</button><button disabled={isSaving} className="rounded-lg bg-[#ff8a70] px-3 py-2 text-sm font-extrabold text-white disabled:opacity-60">{isSaving ? 'Saving…' : 'Rename'}</button></div>
          </form> : <>
            <h2 id="library-dialog-title" className="text-xl font-extrabold">Delete {kindLabel(pendingAction.kind).toLowerCase()}?</h2>
            <p className="mt-2 text-sm font-semibold text-[#74655b]">“{pendingAction.item.name}” will be permanently deleted.</p>
            {error ? <p className="mt-3 rounded-lg bg-[#ffe2d7] px-3 py-2 text-sm font-bold text-[#9a4a39]">{error}</p> : null}
            <div className="mt-5 flex justify-end gap-2"><button type="button" disabled={isSaving} className="rounded-lg bg-[#f7e5da] px-3 py-2 text-sm font-bold disabled:opacity-60" onClick={closeDialog}>Cancel</button><button type="button" disabled={isSaving} className="rounded-lg bg-[#d95c4e] px-3 py-2 text-sm font-extrabold text-white disabled:opacity-60" onClick={() => void runDelete()}>{isSaving ? 'Deleting…' : 'Delete'}</button></div>
          </>}
        </section>
      </div> : null}
    </main>
  )
}

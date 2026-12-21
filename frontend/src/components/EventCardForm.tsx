import { useState } from 'react'
import { deleteEventCard, updateEventCard } from '../api/admin'
import { imageUrl, uploadImage } from '../api/images'
import { getErrorMessage, isUnauthorized } from '../api/client'
import type { AdminEvent, EventCardInput } from '../types'

interface Props {
  event: AdminEvent
  onSaved: (card: EventCardInput) => void // back to the list, with the new card
  onDeleted: (now: { title: string; description: string | null }) => void // back to the list: the card is gone
  onCancel: () => void
  onLoggedOut: () => void
}

// The Events tab → "Card": what visitors see when they click the event on the map.
// Mostly for fires at sea: the satellite only says "heat here"; the admin finds out which ship it was
// and writes its card (name, what happened, a photo, the source). Saving marks the event "checked":
// a checked fire at sea is not deleted after 24 hours, and its icon gets the gold ring on the map.
export default function EventCardForm({ event, onSaved, onDeleted, onCancel, onLoggedOut }: Props) {
  const [title, setTitle] = useState(event.title)
  const [description, setDescription] = useState(event.description ?? '')
  const [imageId, setImageId] = useState<number | null>(event.image_id)
  const [source, setSource] = useState(event.source ?? '')
  const [uploading, setUploading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  function handleError(err: unknown) {
    if (isUnauthorized(err)) onLoggedOut()
    else setError(getErrorMessage(err))
  }

  async function upload(file: File | undefined) {
    if (!file) return
    setError('')
    setUploading(true)
    try {
      setImageId(await uploadImage(file))
    } catch (err) {
      handleError(err)
    } finally {
      setUploading(false)
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError('')
    setSaving(true)
    const card: EventCardInput = {
      title: title.trim(),
      description: description.trim() || null,
      image_id: imageId,
      source: source.trim() || null,
    }
    try {
      await updateEventCard(event.id, card)
      onSaved(card)
    } catch (err) {
      handleError(err)
      setSaving(false)
    }
  }

  // Removes the photo, the source and "checked". A satellite fire gets its satellite title and text back,
  // and if it is older than a day, the next satellite check removes it like any other old fire.
  async function handleDelete() {
    const satellite = event.created_by_username === 'Satellite (automatic)'
    const warning = satellite
      ? 'Delete this card? The photo and source are removed, and the fire goes back to "Seen by satellite, not checked". If it is older than a day, it will then leave the map.'
      : 'Delete this card? The photo and source are removed. The title and text stay.'
    if (!window.confirm(warning)) return
    setError('')
    setSaving(true)
    try {
      onDeleted(await deleteEventCard(event.id))
    } catch (err) {
      handleError(err)
      setSaving(false)
    }
  }

  return (
    <form className="card" onSubmit={handleSubmit}>
      <h2>Event card</h2>
      <p className="muted">
        {event.type_name} · {new Date(event.occurred_at).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })} ·
        by {event.created_by_username}
        {event.checked && ' · already checked'}
      </p>
      <p className="hint">
        Visitors see this card when they click the event on the map. Saving marks it as checked by your team. Use photos you are
        allowed to use (your own, official releases, Wikimedia) and no graphic pictures.
      </p>
      {event.status !== 'confirmed' && (
        <p className="hint">This event is {event.status}: visitors only see it once you confirm it.</p>
      )}

      <label>
        <span>
          Title <span className="field-note">(e.g. "Tanker MV Sounion on fire")</span>
        </span>
        <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} required dir="auto" />
      </label>

      <label>
        <span>
          What happened <span className="field-note">(optional, {description.length}/4000)</span>
        </span>
        <textarea value={description} onChange={(e) => setDescription(e.target.value)} maxLength={4000} rows={4} dir="auto" />
      </label>

      <div className="field">
        <span className="field-label">
          Photo <span className="field-note">(optional, max 2 MB)</span>
        </span>
        {imageId !== null ? (
          <div className="cover-preview">
            <img src={imageUrl(imageId)} alt="The event's photo" />
            <button type="button" className="btn btn-small btn-ghost" onClick={() => setImageId(null)}>
              Remove
            </button>
          </div>
        ) : (
          <input
            type="file"
            accept="image/png,image/jpeg,image/gif,image/webp"
            disabled={uploading}
            onChange={(e) => upload(e.target.files?.[0])}
          />
        )}
        {uploading && <span className="field-note">Uploading…</span>}
      </div>

      <label>
        <span>
          Source <span className="field-note">(a link, or a name like "US Navy")</span>
        </span>
        <input value={source} onChange={(e) => setSource(e.target.value)} maxLength={500} placeholder="https://…" />
      </label>

      {error && <p className="error">{error}</p>}

      <div className="form-actions">
        {/* Only a card that was saved can be deleted */}
        {event.checked && (
          <button type="button" className="btn btn-danger card-delete" disabled={saving} onClick={handleDelete}>
            Delete card
          </button>
        )}
        <button type="button" className="btn btn-ghost" disabled={saving} onClick={onCancel}>
          Cancel
        </button>
        <button type="submit" className="btn" disabled={saving || uploading}>
          {saving ? 'Saving…' : 'Save card'}
        </button>
      </div>
    </form>
  )
}
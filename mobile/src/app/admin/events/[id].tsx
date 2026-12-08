// Add an event, or change one (title, type, place, time…). New events start unverified unless chosen otherwise.
import { useEffect, useState } from 'react'
import { Stack, router, useLocalSearchParams } from 'expo-router'
import { createEvent, fetchAdminEvents, fetchEventTypes, updateEvent } from '../../../api/admin'
import { getErrorMessage } from '../../../api/client'
import CountryField from '../../../components/CountryField'
import LocationField from '../../../components/LocationField'
import { Button, ErrorText, Field, Loading, Muted, Screen, Select } from '../../../components/ui'
import { localInput, parseLocalInput } from '../../../lib/format'
import { useMapData } from '../../../lib/data'
import type { EventStatus, EventType } from '../../../lib/types'

export default function EventEditor() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const isNew = id === 'new'
  const { reload } = useMapData()
  const [types, setTypes] = useState<EventType[]>([])
  const [loaded, setLoaded] = useState(isNew)

  const [title, setTitle] = useState('')
  const [typeId, setTypeId] = useState<number | null>(null)
  const [country, setCountry] = useState('')
  const [point, setPoint] = useState<[number, number] | null>(null)
  const [when, setWhen] = useState(localInput())
  const [status, setStatus] = useState<EventStatus>('unverified')
  const [description, setDescription] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    fetchEventTypes()
      .then(setTypes)
      .catch((err) => setError(getErrorMessage(err)))
    if (isNew) return
    fetchAdminEvents()
      .then((list) => {
        const e = list.find((x) => x.id === Number(id))
        if (!e) return setError('This event was not found (it may have been deleted).')
        setTitle(e.title)
        setTypeId(e.event_type_id)
        setCountry(e.country_code ?? '')
        setPoint([e.lng, e.lat])
        setWhen(localInput(new Date(e.occurred_at)))
        setStatus(e.status)
        setDescription(e.description ?? '')
      })
      .catch((err) => setError(getErrorMessage(err)))
      .finally(() => setLoaded(true))
  }, [id])

  async function save() {
    setError('')
    const occurredAt = parseLocalInput(when)
    if (!title.trim()) return setError('Write a title')
    if (!typeId) return setError('Choose a type')
    if (!country) return setError('Choose a country')
    if (!point) return setError('Pick the location on the map')
    if (!occurredAt) return setError('Write the time as YYYY-MM-DD HH:MM, e.g. 2026-12-08 14:30')
    setBusy(true)
    try {
      const input = {
        title: title.trim(),
        description,
        event_type_id: typeId,
        lng: point[0],
        lat: point[1],
        country_code: country,
        occurred_at: occurredAt,
        status,
      }
      if (isNew) await createEvent(input)
      else await updateEvent(Number(id), input)
      reload() // the public map shows the change too
      router.back()
    } catch (err) {
      setError(getErrorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  if (!loaded) return <Loading />

  return (
    <Screen>
      <Stack.Screen options={{ title: isNew ? 'Add event' : 'Edit event' }} />
      {isNew && <Muted>New events are hidden from the public map until confirmed.</Muted>}
      <Field label="Title" value={title} onChangeText={setTitle} maxLength={200} />
      <Select label="Type" value={typeId} onChange={setTypeId} options={types.map((t) => ({ value: t.id, label: t.name }))} />
      <CountryField value={country} onChange={setCountry} />
      <LocationField value={point} onChange={setPoint} />
      <Field label="When it happened (your local time)" value={when} onChangeText={setWhen} placeholder="2026-12-08 14:30" autoCapitalize="none" />
      {isNew && (
        <Select
          label="Status"
          value={status}
          onChange={setStatus}
          options={[
            { value: 'unverified', label: 'Unverified (hidden)' },
            { value: 'confirmed', label: 'Confirmed (on the map)' },
            { value: 'false', label: 'False' },
          ]}
        />
      )}
      <Field label="Description (optional)" value={description} onChangeText={setDescription} multiline />
      <ErrorText>{error}</ErrorText>
      <Button title={isNew ? 'Save event' : 'Save changes'} onPress={save} busy={busy} />
    </Screen>
  )
}

// Add or change one base: its type, name, country, place, and for air defence / radar sites the system there
import { useEffect, useState } from 'react'
import { Stack, router, useLocalSearchParams } from 'expo-router'
import { createLocation, deleteLocation, fetchLocationTypes, updateLocation } from '../../../api/admin'
import { fetchLocations, fetchWeapons } from '../../../api/public'
import { getErrorMessage } from '../../../api/client'
import CountryField from '../../../components/CountryField'
import IconField from '../../../components/IconField'
import LocationField from '../../../components/LocationField'
import { Button, ErrorText, Field, Loading, Screen, Select } from '../../../components/ui'
import { confirm } from '../../../lib/confirm'
import { useMapData } from '../../../lib/data'
import type { LocationType, Weapon } from '../../../lib/types'

const NO_SYSTEM = 0

export default function BaseEditor() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const isNew = id === 'new'
  const { reload } = useMapData()
  const [types, setTypes] = useState<LocationType[]>([])
  const [systems, setSystems] = useState<Weapon[]>([])
  const [loaded, setLoaded] = useState(isNew)

  const [type, setType] = useState('')
  const [name, setName] = useState('')
  const [country, setCountry] = useState('')
  const [point, setPoint] = useState<[number, number] | null>(null)
  const [description, setDescription] = useState('')
  const [weaponId, setWeaponId] = useState<number | null>(null)
  const [iconId, setIconId] = useState<number | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    fetchLocationTypes().then(setTypes).catch((err) => setError(getErrorMessage(err)))
    fetchWeapons()
      .then((list) => setSystems(list.filter((w) => w.type_code === 'air_defence' || w.type_code === 'radar')))
      .catch(() => {})
    if (isNew) return
    fetchLocations()
      .then((list) => {
        const b = list.find((x) => x.id === Number(id))
        if (!b) return setError('This base was not found.')
        setType(b.type_code)
        setName(b.name)
        setCountry(b.country_code)
        setPoint([b.lng, b.lat])
        setDescription(b.description ?? '')
        setWeaponId(b.weapon_id)
        setIconId(b.icon_id)
      })
      .catch((err) => setError(getErrorMessage(err)))
      .finally(() => setLoaded(true))
  }, [id])

  // Only a system that fits the type (air defence site → air defence systems, radar site → radars)
  const fitting = systems.filter((w) => w.type_code === type).sort((a, b) => a.name.localeCompare(b.name))

  async function save() {
    setError('')
    if (!type) return setError('Choose a type')
    if (!name.trim()) return setError('Write a name')
    if (!country) return setError('Choose a country')
    if (!point) return setError('Pick the location on the map')
    setBusy(true)
    try {
      const input = {
        type,
        name: name.trim(),
        country_code: country,
        description: description.trim() || null,
        lng: point[0],
        lat: point[1],
        weapon_id: fitting.some((w) => w.id === weaponId) ? weaponId : null,
        icon_id: iconId,
      }
      if (isNew) await createLocation(input)
      else await updateLocation(Number(id), input)
      reload()
      router.back()
    } catch (err) {
      setError(getErrorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  async function remove() {
    if (!(await confirm('Delete this base?', `"${name}" — this can't be undone.`))) return
    try {
      await deleteLocation(Number(id))
      reload()
      router.back()
    } catch (err) {
      setError(getErrorMessage(err))
    }
  }

  if (!loaded) return <Loading />

  return (
    <Screen>
      <Stack.Screen options={{ title: isNew ? 'Add base' : 'Edit base' }} />
      <Select label="Type" value={type || null} onChange={setType} options={types.map((t) => ({ value: t.code, label: t.name }))} />
      <Field label="Name" value={name} onChangeText={setName} />
      <CountryField value={country} onChange={setCountry} />
      <LocationField value={point} onChange={setPoint} />
      {fitting.length > 0 && (
        <Select
          label="System at this site"
          value={weaponId ?? NO_SYSTEM}
          onChange={(v) => setWeaponId(v === NO_SYSTEM ? null : v)}
          options={[
            { value: NO_SYSTEM, label: 'None / unknown' },
            ...fitting.map((w) => ({ value: w.id, label: `${w.name} · ${w.country_name} · ${w.range_km} km` })),
          ]}
        />
      )}
      <IconField value={iconId} onChange={setIconId} />
      <Field label="Description (optional)" value={description} onChangeText={setDescription} multiline />
      <ErrorText>{error}</ErrorText>
      <Button title={isNew ? 'Add base' : 'Save changes'} onPress={save} busy={busy} />
      {!isNew && <Button title="Delete" kind="danger" onPress={remove} />}
    </Screen>
  )
}

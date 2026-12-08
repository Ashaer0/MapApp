// Add or change a weapon. Air defence systems and radars get linked to their sites on the map by name.
import { useEffect, useState } from 'react'
import { Stack, router, useLocalSearchParams } from 'expo-router'
import { createWeapon, deleteWeapon, fetchWeaponTypes, updateWeapon } from '../../../api/admin'
import { fetchSides, fetchWeapons } from '../../../api/public'
import { getErrorMessage } from '../../../api/client'
import CountryField from '../../../components/CountryField'
import SideField from '../../../components/SideField'
import { Button, ErrorText, Field, Loading, Screen, Select, SuccessText } from '../../../components/ui'
import { confirm } from '../../../lib/confirm'
import { useMapData } from '../../../lib/data'
import type { Side, WeaponType } from '../../../lib/types'

export default function WeaponEditor() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const isNew = id === 'new'
  const { reload } = useMapData()
  const [types, setTypes] = useState<WeaponType[]>([])
  const [sides, setSides] = useState<Side[]>([])
  const [loaded, setLoaded] = useState(isNew)

  const [name, setName] = useState('')
  const [typeId, setTypeId] = useState<number | null>(null)
  const [country, setCountry] = useState('')
  const [sideId, setSideId] = useState<number | null>(null)
  const [range, setRange] = useState('')
  const [source, setSource] = useState('')
  const [description, setDescription] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')

  useEffect(() => {
    fetchWeaponTypes().then(setTypes).catch((err) => setError(getErrorMessage(err)))
    fetchSides().then(setSides).catch(() => {})
    if (isNew) return
    fetchWeapons()
      .then((list) => {
        const w = list.find((x) => x.id === Number(id))
        if (!w) return setError('This weapon was not found.')
        setName(w.name)
        setTypeId(w.weapon_type_id)
        setCountry(w.country_code)
        setSideId(w.side_id)
        setRange(String(w.range_km))
        setSource(w.source ?? '')
        setDescription(w.description ?? '')
      })
      .catch((err) => setError(getErrorMessage(err)))
      .finally(() => setLoaded(true))
  }, [id])

  async function save() {
    setError('')
    setMessage('')
    const km = Number(range)
    if (!name.trim()) return setError('Write a name')
    if (!typeId) return setError('Choose a type')
    if (!country) return setError('Choose a country')
    if (!Number.isFinite(km) || km <= 0) return setError('The range must be a number of km above 0')
    setBusy(true)
    try {
      const input = { name: name.trim(), weapon_type_id: typeId, country, side_id: sideId, range_km: km, source, description }
      const saved = isNew ? await createWeapon(input) : await updateWeapon(Number(id), input)
      reload()
      if (saved.linked_sites) {
        setMessage(`Saved. ${saved.linked_sites} site(s) on the map were linked to it.`)
        if (isNew) router.setParams({ id: String(saved.id) })
      } else router.back()
    } catch (err) {
      setError(getErrorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  async function remove() {
    if (!(await confirm('Delete this weapon?', `"${name}" — sites using it lose their range.`))) return
    try {
      await deleteWeapon(Number(id))
      reload()
      router.back()
    } catch (err) {
      setError(getErrorMessage(err))
    }
  }

  if (!loaded) return <Loading />

  return (
    <Screen>
      <Stack.Screen options={{ title: isNew ? 'Add weapon' : 'Edit weapon' }} />
      <Field label="Name" value={name} onChangeText={setName} placeholder="e.g. Burkan-2H" />
      <Select label="Type" value={typeId} onChange={setTypeId} options={types.map((t) => ({ value: t.id, label: t.name }))} />
      <CountryField
        value={country}
        onChange={(c) => {
          setCountry(c)
          if (sides.find((s) => s.id === sideId)?.country_code !== c) setSideId(null)
        }}
      />
      <SideField sides={sides} country={country} value={sideId} onChange={setSideId} onCreated={(s) => setSides((l) => [...l, s])} />
      <Field
        label="Range (km)"
        value={range}
        onChangeText={setRange}
        keyboardType="decimal-pad"
        hint="For jets and drones that fly back: the combat radius (about half the full range)."
      />
      <Field label="Source (optional)" value={source} onChangeText={setSource} placeholder="Where the range comes from" />
      <Field label="Description (optional)" value={description} onChangeText={setDescription} multiline />
      <ErrorText>{error}</ErrorText>
      <SuccessText>{message}</SuccessText>
      <Button title={isNew ? 'Add weapon' : 'Save changes'} onPress={save} busy={busy} />
      {!isNew && <Button title="Delete" kind="danger" onPress={remove} />}
    </Screen>
  )
}

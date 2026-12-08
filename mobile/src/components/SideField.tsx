// Who has it: a side of the chosen country (or none), with "New side…" to add one
import { useState } from 'react'
import { View } from 'react-native'
import { createSide } from '../api/admin'
import { getErrorMessage } from '../api/client'
import { Button, ErrorText, Field, Row, Select } from './ui'
import type { Side } from '../lib/types'

const NONE = 0
const NEW = -1

export default function SideField({
  sides,
  country,
  value,
  onChange,
  onCreated,
}: {
  sides: Side[]
  country: string
  value: number | null
  onChange: (id: number | null) => void
  onCreated: (side: Side) => void
}) {
  const [creating, setCreating] = useState(false)
  const [name, setName] = useState('')
  const [color, setColor] = useState('#E5484D')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function add() {
    setError('')
    if (!/^#[0-9a-fA-F]{6}$/.test(color)) return setError('Color must look like #E5484D')
    setBusy(true)
    try {
      const side = await createSide({ country, name: name.trim(), color })
      onCreated(side)
      onChange(side.id)
      setCreating(false)
      setName('')
    } catch (err) {
      setError(getErrorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <View style={{ gap: 8 }}>
      <Select
        label="Side"
        value={creating ? NEW : (value ?? NONE)}
        onChange={(v) => {
          if (v === NEW) return setCreating(true)
          setCreating(false)
          onChange(v === NONE ? null : v)
        }}
        options={[
          { value: NONE, label: 'No side (the whole country)' },
          ...sides.filter((s) => s.country_code === country).map((s) => ({ value: s.id, label: s.name })),
          ...(country ? [{ value: NEW, label: 'New side…' }] : []),
        ]}
      />
      {creating && (
        <View style={{ gap: 8 }}>
          <Field label="New side's name" value={name} onChangeText={setName} placeholder="e.g. Houthis" />
          <Field label="Color" value={color} onChangeText={setColor} autoCapitalize="characters" hint="Frontlines and range rings use it, e.g. #A52714" />
          <ErrorText>{error}</ErrorText>
          <Row>
            <Button small kind="ghost" title="Cancel" onPress={() => setCreating(false)} />
            <Button small title="Add side" busy={busy} disabled={!name.trim()} onPress={add} />
          </Row>
        </View>
      )}
    </View>
  )
}

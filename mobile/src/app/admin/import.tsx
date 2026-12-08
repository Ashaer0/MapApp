// Import map: one KML / KMZ with several folders (bases, frontlines, strikes).
// Step 1 reads the file and guesses what each folder is. Step 2 saves everything as chosen (all or nothing).
import { useEffect, useState } from 'react'
import { StyleSheet, Switch, Text, View } from 'react-native'
import { fetchEventTypes, fetchLocationTypes, importMap, previewMapImport } from '../../api/admin'
import { fetchSides } from '../../api/public'
import { getErrorMessage } from '../../api/client'
import CountryField from '../../components/CountryField'
import { Button, Card, ErrorText, Field, Muted, Row, Screen, Select, SuccessText } from '../../components/ui'
import { pickKmlFile } from '../../lib/pickFile'
import { today } from '../../lib/format'
import { useMapData } from '../../lib/data'
import { colors, space } from '../../lib/theme'
import type { EventType, FolderAction, FolderChoice, LocationType, MapImportPreview, PickedFile, Side } from '../../lib/types'

const ACTIONS: { value: FolderAction; label: string }[] = [
  { value: 'bases', label: 'Bases' },
  { value: 'layer', label: 'Frontline layer' },
  { value: 'events', label: 'Strikes / events' },
  { value: 'skip', label: 'Skip' },
]

export default function AdminImport() {
  const { reload } = useMapData()
  const [file, setFile] = useState<PickedFile | null>(null)
  const [country, setCountry] = useState('')
  const [date, setDate] = useState(today())
  const [preview, setPreview] = useState<MapImportPreview | null>(null)
  const [choices, setChoices] = useState<FolderChoice[]>([])
  const [types, setTypes] = useState<LocationType[]>([])
  const [eventTypes, setEventTypes] = useState<EventType[]>([])
  const [sides, setSides] = useState<Side[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [result, setResult] = useState('')

  useEffect(() => {
    fetchLocationTypes().then(setTypes).catch(() => {})
    fetchEventTypes().then(setEventTypes).catch(() => {})
    fetchSides().then(setSides).catch(() => {})
  }, [])

  async function chooseFile() {
    const picked = await pickKmlFile()
    if (picked === 'wrong-type') return setError('Choose a .kml or .kmz file')
    if (picked) {
      setFile(picked)
      setPreview(null)
      setResult('')
      setError('')
    }
  }

  async function read() {
    if (!file || !country) return setError('Choose a file and the main country')
    setError('')
    setResult('')
    setBusy(true)
    try {
      const data = await previewMapImport(file, country)
      setPreview(data)
      setChoices(
        data.folders.map((f) => ({
          index: f.index,
          action: f.action,
          typeCode: f.typeCode,
          fileCountry: false,
          sideId: f.sideId,
          layerName: f.layerName,
          eventTypeId: null,
        })),
      )
    } catch (err) {
      setError(getErrorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  const change = (index: number, patch: Partial<FolderChoice>) => setChoices((list) => list.map((c) => (c.index === index ? { ...c, ...patch } : c)))

  const missing = choices.filter((c) => (c.action === 'layer' && (!c.sideId || !c.layerName?.trim())) || (c.action === 'events' && !c.eventTypeId))
  const nothing = choices.every((c) => c.action === 'skip')

  async function save() {
    if (!file || !preview) return
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return setError('The date must look like 2026-12-08')
    setError('')
    setBusy(true)
    try {
      const r = await importMap(file, country, date, choices)
      const parts = [
        `${r.bases.saved} bases saved (${r.bases.duplicates} already there)`,
        ...r.layers.map((l) => `layer "${l.name}" ${l.replaced ? 'replaced' : 'saved'}: ${l.areas} areas, ${l.lines} lines`),
        `${r.events.saved} events saved (${r.events.duplicates} already there)`,
      ]
      if (r.invalid) parts.push(`${r.invalid} items could not be read`)
      const missingSystems = Object.keys(r.bases.missing)
      if (missingSystems.length) parts.push(`Systems not in Weapons yet: ${missingSystems.join(', ')}`)
      setResult(parts.join('\n'))
      setPreview(null)
      setFile(null)
      reload()
    } catch (err) {
      setError(getErrorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  const sideOptions = sides.filter((s) => s.country_code === country).map((s) => ({ value: s.id, label: s.name }))

  return (
    <Screen>
      <Card>
        <Muted>One KML / KMZ (e.g. exported from Google My Maps) with folders of bases, frontlines and strikes.</Muted>
        <Row>
          <Text style={{ flex: 1, color: file ? colors.text : colors.muted }} numberOfLines={1}>
            {file ? file.name : 'No file chosen'}
          </Text>
          <Button small kind="ghost" title="Choose file" onPress={chooseFile} />
        </Row>
        <CountryField label="Main country" value={country} onChange={setCountry} />
        <Field label="Date of the situation (for frontlines)" value={date} onChangeText={setDate} autoCapitalize="none" />
        <Button title="Read the file" kind={preview ? 'ghost' : 'primary'} onPress={read} busy={busy && !preview} disabled={!file || !country} />
      </Card>

      <ErrorText>{error}</ErrorText>
      <SuccessText>{result}</SuccessText>

      {preview && (
        <>
          <Muted>
            {preview.found} items in {preview.folders.length} folders. Check what each folder is, then import.
          </Muted>
          {preview.folders.map((f) => {
            const c = choices.find((x) => x.index === f.index)!
            const otherCountries = Object.keys(f.countries).filter((code) => code !== country)
            return (
              <Card key={f.index} style={c.action === 'skip' ? { opacity: 0.6 } : undefined}>
                <Text style={styles.folder}>{f.name || '(no name)'}</Text>
                <Muted>
                  {[f.points && `${f.points} pins`, f.areas && `${f.areas} areas`, f.lines && `${f.lines} lines`].filter(Boolean).join(' · ')}
                </Muted>
                <Select label="Import as" value={c.action} onChange={(action) => change(f.index, { action })} options={ACTIONS} />

                {c.action === 'bases' && (
                  <View style={{ gap: space.sm }}>
                    <Muted>
                      {Object.entries(f.baseTypes)
                        .map(([code, n]) => `${types.find((t) => t.code === code)?.name ?? code} ${n}`)
                        .join(' · ') || 'No pin has a clear type'}
                    </Muted>
                    {f.unclear > 0 && (
                      <Select
                        label={`Type for the ${f.unclear} pins with no clear type`}
                        value={c.typeCode ?? null}
                        onChange={(typeCode) => change(f.index, { typeCode })}
                        options={types.map((t) => ({ value: t.code, label: t.name }))}
                      />
                    )}
                    {f.systems.linked > 0 && <Muted>{f.systems.linked} air defence / radar sites linked to their system.</Muted>}
                  </View>
                )}

                {c.action === 'layer' && (
                  <View style={{ gap: space.sm }}>
                    <Select label="Side" value={c.sideId ?? null} onChange={(sideId) => change(f.index, { sideId })} options={sideOptions} />
                    {sideOptions.length === 0 && <Muted>This country has no sides yet: add one in Frontlines or Weapons first.</Muted>}
                    <Field label="Layer name" value={c.layerName ?? ''} onChangeText={(layerName) => change(f.index, { layerName })} />
                  </View>
                )}

                {c.action === 'events' && (
                  <Select
                    label="Event type"
                    value={c.eventTypeId ?? null}
                    onChange={(eventTypeId) => change(f.index, { eventTypeId })}
                    options={eventTypes.map((t) => ({ value: t.id, label: t.name }))}
                  />
                )}

                {(c.action === 'bases' || c.action === 'events') && otherCountries.length > 0 && (
                  <Row style={{ justifyContent: 'space-between' }}>
                    <Text style={{ color: colors.text, flex: 1 }}>
                      Some pins are in {otherCountries.join(', ')}. Put all of them in {country}?
                    </Text>
                    <Switch value={c.fileCountry === true} onValueChange={(v) => change(f.index, { fileCountry: v })} />
                  </Row>
                )}
              </Card>
            )
          })}
          {missing.length > 0 && <ErrorText>Some folders still need a side, a layer name or an event type.</ErrorText>}
          <Button title="Import" onPress={save} busy={busy} disabled={missing.length > 0 || nothing} />
        </>
      )}
    </Screen>
  )
}

const styles = StyleSheet.create({
  folder: { color: colors.text, fontSize: 16, fontWeight: '600', writingDirection: 'auto' },
})

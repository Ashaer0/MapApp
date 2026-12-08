// Frontline layers: upload a KML / KMZ as a new version of a layer, hide a layer from the map, delete a version.
// (Drawing shapes by hand is only on the website: it needs a big screen and a mouse.)
import { useCallback, useEffect, useState } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { deleteLayerVersion, fetchLayerVersions, importLayer, setLayerHidden } from '../../api/admin'
import { fetchSides } from '../../api/public'
import { getErrorMessage } from '../../api/client'
import CountryField from '../../components/CountryField'
import SideField from '../../components/SideField'
import { Button, Card, ErrorText, Field, Loading, Muted, Pill, Row, Screen, SectionLabel, SuccessText } from '../../components/ui'
import { confirm } from '../../lib/confirm'
import { useMapData } from '../../lib/data'
import { today } from '../../lib/format'
import { pickKmlFile } from '../../lib/pickFile'
import { colors, space } from '../../lib/theme'
import type { LayerVersion, PickedFile, Side } from '../../lib/types'

export default function AdminFrontlines() {
  const { reload } = useMapData()
  const [versions, setVersions] = useState<LayerVersion[] | null>(null)
  const [sides, setSides] = useState<Side[]>([])
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')

  // The upload form
  const [file, setFile] = useState<PickedFile | null>(null)
  const [country, setCountry] = useState('')
  const [sideId, setSideId] = useState<number | null>(null)
  const [name, setName] = useState('')
  const [date, setDate] = useState(today())
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    try {
      setVersions(await fetchLayerVersions())
    } catch (err) {
      setError(getErrorMessage(err))
    }
  }, [])

  useEffect(() => {
    load()
    fetchSides().then(setSides).catch(() => {})
  }, [load])

  async function chooseFile() {
    const picked = await pickKmlFile()
    if (picked === 'wrong-type') return setError('Choose a .kml or .kmz file')
    if (picked) {
      setFile(picked)
      setError('')
      if (!name) setName(picked.name.replace(/\.(kml|kmz)$/i, ''))
    }
  }

  async function upload() {
    setError('')
    setMessage('')
    if (!file) return setError('Choose a file')
    if (!sideId) return setError('Choose the side whose layer this is')
    if (!name.trim()) return setError('Write the layer name')
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return setError('The date must look like 2026-12-08')
    setBusy(true)
    try {
      const r = await importLayer({ file, name: name.trim(), sideId, date })
      setMessage(`${r.replaced ? 'Replaced' : 'Saved'}: ${r.areas} areas, ${r.lines} lines, ${r.icons} icons.`)
      setFile(null)
      await load()
      reload()
    } catch (err) {
      setError(getErrorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  async function toggleHidden(v: LayerVersion) {
    try {
      await setLayerHidden(v.name, !v.hidden)
      await load()
      reload()
    } catch (err) {
      setError(getErrorMessage(err))
    }
  }

  async function remove(v: LayerVersion) {
    if (!(await confirm('Delete this version?', `${v.name} · ${v.snapshot_date} — the previous version (if any) shows again.`))) return
    try {
      await deleteLayerVersion(v.id)
      await load()
      reload()
    } catch (err) {
      setError(getErrorMessage(err))
    }
  }

  // Versions grouped by layer name, newest first
  const byLayer = new Map<string, LayerVersion[]>()
  for (const v of versions ?? []) byLayer.set(v.name, [...(byLayer.get(v.name) ?? []), v])

  return (
    <Screen>
      <Card>
        <Text style={styles.cardTitle}>Upload a layer</Text>
        <Muted>A KML / KMZ of areas and lines (Google My Maps, Google Earth). Same name and date = replaces that version.</Muted>
        <Row>
          <Text style={{ flex: 1, color: file ? colors.text : colors.muted }} numberOfLines={1}>
            {file ? file.name : 'No file chosen'}
          </Text>
          <Button small kind="ghost" title="Choose file" onPress={chooseFile} />
        </Row>
        <CountryField
          value={country}
          onChange={(c) => {
            setCountry(c)
            setSideId(null)
          }}
        />
        {country ? <SideField sides={sides} country={country} value={sideId} onChange={setSideId} onCreated={(s) => setSides((l) => [...l, s])} /> : null}
        <Field label="Layer name" value={name} onChangeText={setName} placeholder="e.g. Taiz front" />
        <Field label="Date of the situation" value={date} onChangeText={setDate} placeholder="2026-12-08" autoCapitalize="none" />
        <Button title="Upload" onPress={upload} busy={busy} />
      </Card>

      <ErrorText>{error}</ErrorText>
      <SuccessText>{message}</SuccessText>

      <SectionLabel>Saved layers</SectionLabel>
      {versions === null && !error && <Loading />}
      {versions?.length === 0 && <Muted>No layers yet.</Muted>}
      {[...byLayer.entries()].map(([layerName, list]) => {
        const hidden = list[0].hidden
        return (
          <Card key={layerName} style={hidden ? { opacity: 0.7 } : undefined}>
            <Row>
              <View style={[styles.dot, { backgroundColor: list[0].side_color }]} />
              <Text style={[styles.cardTitle, { flex: 1 }]}>{layerName}</Text>
              {hidden && <Pill>Hidden</Pill>}
            </Row>
            <Muted>
              {list[0].side_name} · {list[0].country_code}
            </Muted>
            {list.map((v, i) => (
              <Row key={v.id}>
                <Text style={{ flex: 1, color: colors.text }}>
                  {v.snapshot_date} · {v.shape_count} shapes{i === 0 ? ' (shown)' : ''}
                </Text>
                <Button small kind="danger" title="Delete" onPress={() => remove(v)} />
              </Row>
            ))}
            <Button small kind="ghost" title={hidden ? 'Show on the map' : 'Hide from the map'} onPress={() => toggleHidden(list[0])} />
          </Card>
        )
      })}
    </Screen>
  )
}

const styles = StyleSheet.create({
  cardTitle: { color: colors.text, fontSize: 16, fontWeight: '600' },
  dot: { width: 12, height: 12, borderRadius: 6 },
})

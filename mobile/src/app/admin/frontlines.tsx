// Frontline layers, as on the website's Frontlines tab (without the drawing editor):
//   * upload a KML / KMZ: a new layer per folder of the file, or a new version of one layer
//   * a layer's side is optional (no side = a layer of the country only)
//   * per layer: its versions with their notes, put an old version back, delete a version, hide the layer
// (Drawing shapes by hand is only on the website: it needs a big screen and a mouse.)
import { useCallback, useEffect, useRef, useState } from 'react'
import { StyleSheet, Switch, Text, View } from 'react-native'
import { deleteLayerVersion, fetchLayerVersions, fetchUploadFolders, importLayer, restoreLayerVersion, setLayerHidden } from '../../api/admin'
import { fetchSides } from '../../api/public'
import { getErrorMessage } from '../../api/client'
import CountryField from '../../components/CountryField'
import SideField from '../../components/SideField'
import { Button, Card, ErrorText, Field, Loading, Muted, Pill, Row, Screen, SectionLabel, Select, SuccessText } from '../../components/ui'
import { confirm } from '../../lib/confirm'
import { useMapData } from '../../lib/data'
import { today } from '../../lib/format'
import { pickKmlFile } from '../../lib/pickFile'
import { colors, space } from '../../lib/theme'
import type { LayerVersion, PickedFile, Side, UploadFolder } from '../../lib/types'

const NEW_LAYER = '' // the "Layer" choice for a new layer

// A folder of the chosen file: saved as its own layer when "on"
interface FolderRow extends UploadFolder {
  on: boolean
  layerName: string
}

const SOURCE_LABEL: Record<string, string> = { drawn: 'drawn on the map', upload: 'KML / KMZ upload', restore: 'old version put back' }

// "3 areas · 1 line"
function shapeCount(f: { areas: number; lines: number; icons: number }): string {
  const part = (n: number, one: string) => (n === 0 ? '' : `${n} ${one}${n === 1 ? '' : 's'}`)
  return [part(f.areas, 'area'), part(f.lines, 'line'), part(f.icons, 'icon')].filter(Boolean).join(' · ') || 'nothing to draw'
}

export default function AdminFrontlines() {
  const { reload } = useMapData()
  const [versions, setVersions] = useState<LayerVersion[] | null>(null)
  const [sides, setSides] = useState<Side[]>([])
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')

  // The upload form
  const [target, setTarget] = useState(NEW_LAYER) // NEW_LAYER, or the name of the layer that gets a new version
  const [file, setFile] = useState<PickedFile | null>(null)
  const [folders, setFolders] = useState<FolderRow[] | null>(null) // null = not read, or the file has no folders (one layer)
  const [readingFile, setReadingFile] = useState(false)
  const chosenFile = useRef<PickedFile | null>(null) // an older file's folders arriving late are ignored
  const [country, setCountry] = useState('')
  const [sideId, setSideId] = useState<number | null>(null)
  const [name, setName] = useState('')
  const [date, setDate] = useState(today())
  const [note, setNote] = useState('')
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

  // Versions grouped by layer name, the newest version first (the one on the map)
  const byLayer = new Map<string, LayerVersion[]>()
  for (const v of versions ?? []) byLayer.set(v.name, [...(byLayer.get(v.name) ?? []), v])
  for (const list of byLayer.values()) list.sort((a, b) => b.snapshot_date.localeCompare(a.snapshot_date) || b.id - a.id)
  const layerNames = [...byLayer.keys()].sort((a, b) => a.localeCompare(b))

  // A new layer reads the file's folders: each folder becomes its own layer.
  // A new version of one layer takes the whole file, so there is nothing to read.
  async function readFolders(picked: PickedFile) {
    setReadingFile(true)
    try {
      const list = await fetchUploadFolders(picked)
      if (chosenFile.current !== picked) return
      if (list.every((f) => f.name === null)) return // no folders: one layer, named in the Layer name field
      const fileName = picked.name.replace(/\.km[lz]$/i, '').trim()
      setFolders(list.map((f) => ({ ...f, on: true, layerName: (f.name ?? fileName).slice(0, 150) })))
    } catch (err) {
      if (chosenFile.current === picked) setError(getErrorMessage(err))
    } finally {
      if (chosenFile.current === picked) setReadingFile(false)
    }
  }

  async function chooseFile() {
    const picked = await pickKmlFile()
    if (picked === 'wrong-type') return setError('Choose a .kml or .kmz file')
    if (!picked) return
    setFile(picked)
    setFolders(null)
    setError('')
    setMessage('')
    chosenFile.current = picked
    if (target === NEW_LAYER) {
      if (!name) setName(picked.name.replace(/\.(kml|kmz)$/i, ''))
      await readFolders(picked)
    }
  }

  // "Layer": a new one, or an existing one (its country and side come with it)
  function chooseTarget(value: string) {
    setTarget(value)
    setFolders(null)
    if (value === NEW_LAYER) {
      setName(file ? file.name.replace(/\.(kml|kmz)$/i, '') : '')
      if (file) readFolders(file)
      return
    }
    chosenFile.current = file // forget folders still being read
    setReadingFile(false)
    const top = byLayer.get(value)?.[0]
    setName(value)
    if (top) {
      setCountry(top.country_code)
      setSideId(top.side_id)
    }
  }

  const changeFolder = (index: number, change: Partial<FolderRow>) => setFolders((list) => list && list.map((f) => (f.index === index ? { ...f, ...change } : f)))

  const chosenFolders = folders?.filter((f) => f.on) ?? []
  const layerCount = new Set(chosenFolders.map((f) => f.layerName.trim().toLowerCase())).size // folders with the same name make one layer

  async function upload() {
    setError('')
    setMessage('')
    if (!file) return setError('Choose a file')
    if (readingFile) return setError('Still reading the file…')
    if (country.length !== 2) return setError('Choose the country of the layer')
    if (folders) {
      if (chosenFolders.length === 0) return setError('Choose at least one folder')
      if (chosenFolders.some((f) => !f.layerName.trim())) return setError('Every chosen folder needs a layer name')
    } else if (!name.trim()) return setError('Write the layer name')
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return setError('The date must look like 2026-12-08')
    setBusy(true)
    try {
      const parts = folders ? { layers: chosenFolders.map((f) => ({ folder: f.index, name: f.layerName.trim() })) } : { name: name.trim() }
      const r = await importLayer({ file, ...parts, sideId, country, date, note: note.trim() || undefined })
      const saved = r.layers
      setMessage(
        saved.length === 1
          ? `${saved[0].replaced ? 'Replaced' : 'Saved'} "${saved[0].name}": ${shapeCount(saved[0])}.`
          : `Saved ${saved.length} layers: ${saved.map((l) => `"${l.name}"`).join(', ')}.`,
      )
      setFile(null)
      setFolders(null)
      chosenFile.current = null
      setNote('')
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

  async function remove(list: LayerVersion[], v: LayerVersion) {
    const isOnMap = list[0].id === v.id
    const effect = !isOnMap ? '' : list[1] ? ` The map goes back to the ${list[1].snapshot_date} version.` : ` It's the only version: "${v.name}" disappears from the map.`
    if (!(await confirm('Delete this version?', `${v.name} · ${v.snapshot_date}.${effect} This can't be undone.`))) return
    try {
      await deleteLayerVersion(v.id)
      await load()
      reload()
    } catch (err) {
      setError(getErrorMessage(err))
    }
  }

  async function restore(v: LayerVersion) {
    if (!(await confirm('Put this version back?', `The ${v.snapshot_date} version of "${v.name}" is saved as a new version dated today and shows on the map.`))) return
    setError('')
    setMessage('')
    try {
      await restoreLayerVersion(v.id)
      setMessage(`The ${v.snapshot_date} version of "${v.name}" is on the map again (saved for today).`)
      await load()
      reload()
    } catch (err) {
      setError(getErrorMessage(err))
    }
  }

  const existing = target !== NEW_LAYER

  return (
    <Screen>
      <Card>
        <Text style={styles.cardTitle}>Upload KML / KMZ</Text>
        <Muted>
          Areas and lines from Google My Maps or Google Earth. For a new layer, every folder of the file becomes its own layer. Same name and date =
          replaces that version.
        </Muted>
        <Select
          label="Layer"
          value={target}
          onChange={chooseTarget}
          searchable={layerNames.length > 8}
          options={[{ value: NEW_LAYER, label: 'New layer(s)' }, ...layerNames.map((n) => ({ value: n, label: `New version of "${n}"` }))]}
        />
        <Row>
          <Text style={{ flex: 1, color: file ? colors.text : colors.muted }} numberOfLines={1}>
            {file ? file.name : 'No file chosen'}
          </Text>
          <Button small kind="ghost" title="Choose file" onPress={chooseFile} />
        </Row>
        {readingFile && <Loading text="Reading the file's folders…" />}

        {folders && (
          <View style={{ gap: space.sm }}>
            <SectionLabel>
              {`Folders: ${chosenFolders.length} of ${folders.length} chosen${layerCount !== chosenFolders.length ? ` (${layerCount} layers)` : ''}`}
            </SectionLabel>
            {folders.map((f) => (
              <View key={f.index} style={[styles.folder, !f.on && { opacity: 0.55 }]}>
                <Row style={{ justifyContent: 'space-between' }}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.folderName}>{f.name ?? '(outside every folder)'}</Text>
                    <Muted>{shapeCount(f)}</Muted>
                  </View>
                  <Switch value={f.on} onValueChange={(on) => changeFolder(f.index, { on })} />
                </Row>
                {f.on && <Field label="Layer name" value={f.layerName} onChangeText={(layerName) => changeFolder(f.index, { layerName })} />}
              </View>
            ))}
            <Muted>Folders with the same layer name are joined into one layer.</Muted>
          </View>
        )}

        {existing ? (
          <Muted>
            {country} · {sides.find((s) => s.id === sideId)?.name ?? 'No side'} (from the layer)
          </Muted>
        ) : (
          <>
            <CountryField
              value={country}
              onChange={(c) => {
                setCountry(c)
                setSideId(null)
              }}
            />
            {country ? <SideField sides={sides} country={country} value={sideId} onChange={setSideId} onCreated={(s) => setSides((l) => [...l, s])} /> : null}
            {country ? <Muted>No side = a layer of the country only (grey on the map). A layer name that already exists keeps its own side.</Muted> : null}
          </>
        )}
        {!folders && !existing && <Field label="Layer name" value={name} onChangeText={setName} placeholder="e.g. Taiz front" />}
        <Field label="Date of the situation" value={date} onChangeText={setDate} placeholder="2026-12-08" autoCapitalize="none" />
        <Field label="What changed (optional)" value={note} onChangeText={setNote} placeholder="e.g. Advance north of Taiz" />
        <Button title={folders && layerCount > 1 ? `Upload ${layerCount} layers` : 'Upload'} onPress={upload} busy={busy} disabled={readingFile} />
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
              {list[0].side_name ?? 'No side'} · {list[0].country_code}
            </Muted>
            {list.map((v, i) => (
              <View key={v.id} style={styles.version}>
                <Row>
                  <Text style={{ flex: 1, color: colors.text }}>
                    {v.snapshot_date} · {v.shape_count} shapes{i === 0 ? ' (on the map)' : ''}
                  </Text>
                  {i > 0 && <Button small kind="ghost" title="Put back" onPress={() => restore(v)} />}
                  <Button small kind="danger" title="Delete" onPress={() => remove(list, v)} />
                </Row>
                <Muted>
                  {[v.created_by_username, v.source ? SOURCE_LABEL[v.source] : ''].filter(Boolean).join(' · ')}
                  {v.note ? `\n“${v.note}”` : ''}
                </Muted>
              </View>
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
  folder: { gap: space.sm, padding: space.md, borderRadius: 8, borderWidth: 1, borderColor: colors.border },
  folderName: { color: colors.text, fontWeight: '600', writingDirection: 'auto' },
  version: { gap: 2, paddingVertical: space.xs },
})

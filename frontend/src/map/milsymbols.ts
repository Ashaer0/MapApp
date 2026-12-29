// Military symbols (NATO APP-6 / MIL-STD-2525), drawn by the milsymbol library.
// A symbol is built from a 15-letter code (SIDC): frame (affiliation) + kind of unit + size (echelon).
import ms from 'milsymbol'
import type { Affiliation, Echelon, OrbatUnit, UnitType } from '../types'

// The kinds of units: the icon inside the frame. code = battle dimension + function id in the SIDC.
export const UNIT_TYPES: { value: UnitType; label: string; code: string }[] = [
  { value: 'infantry', label: 'Infantry', code: 'GUCI---' },
  { value: 'mechanized', label: 'Mechanized infantry', code: 'GUCIZ--' },
  { value: 'motorized', label: 'Motorized infantry', code: 'GUCIM--' },
  { value: 'armor', label: 'Armor (tanks)', code: 'GUCA---' },
  { value: 'anti_tank', label: 'Anti-tank', code: 'GUCAA--' },
  { value: 'artillery', label: 'Artillery', code: 'GUCF---' },
  { value: 'rocket_artillery', label: 'Rocket artillery', code: 'GUCFR--' },
  { value: 'missile', label: 'Missile', code: 'GUCM---' },
  { value: 'air_defence', label: 'Air defence', code: 'GUCD---' },
  { value: 'recon', label: 'Reconnaissance', code: 'GUCR---' },
  { value: 'engineer', label: 'Engineers', code: 'GUCE---' },
  { value: 'signal', label: 'Signals', code: 'GUUS---' },
  { value: 'logistics', label: 'Logistics / supply', code: 'GUSS---' },
  { value: 'medical', label: 'Medical', code: 'GUSM---' },
  { value: 'aviation', label: 'Aviation', code: 'GUCV---' },
  { value: 'helicopter', label: 'Helicopters', code: 'GUCVR--' },
  { value: 'drone', label: 'Drones (UAV)', code: 'GUCVU--' },
  { value: 'special_forces', label: 'Special forces', code: 'FG-----' },
  { value: 'marines', label: 'Marines', code: 'GUCIA--' },
  { value: 'naval', label: 'Naval', code: 'SCL----' },
  { value: 'militia', label: 'Militia / irregular', code: 'GUCI---' },
]

// The sizes: the marks above the frame. code = the 12th letter of the SIDC; mark = how it is written.
export const ECHELONS: { value: Echelon; label: string; code: string; mark: string }[] = [
  { value: 'none', label: 'No size', code: '-', mark: '' },
  { value: 'team', label: 'Team / crew', code: 'A', mark: 'Ø' },
  { value: 'squad', label: 'Squad', code: 'B', mark: '•' },
  { value: 'section', label: 'Section', code: 'C', mark: '••' },
  { value: 'platoon', label: 'Platoon', code: 'D', mark: '•••' },
  { value: 'company', label: 'Company', code: 'E', mark: 'I' },
  { value: 'battalion', label: 'Battalion', code: 'F', mark: 'II' },
  { value: 'regiment', label: 'Regiment', code: 'G', mark: 'III' },
  { value: 'brigade', label: 'Brigade', code: 'H', mark: 'X' },
  { value: 'division', label: 'Division', code: 'I', mark: 'XX' },
  { value: 'corps', label: 'Corps', code: 'J', mark: 'XXX' },
  { value: 'army', label: 'Army', code: 'K', mark: 'XXXX' },
  { value: 'army_group', label: 'Army group', code: 'L', mark: 'XXXXX' },
]

// The frames: rectangle (friend), diamond (hostile), square (neutral), clover (unknown)
export const AFFILIATIONS: { value: Affiliation; label: string; code: string }[] = [
  { value: 'hostile', label: 'Diamond (hostile)', code: 'H' },
  { value: 'friend', label: 'Rectangle (friendly)', code: 'F' },
  { value: 'neutral', label: 'Square (neutral)', code: 'N' },
  { value: 'unknown', label: 'Clover (unknown)', code: 'U' },
]

export const unitTypeLabel = (t: UnitType) => UNIT_TYPES.find((x) => x.value === t)?.label ?? t
export const echelonLabel = (e: Echelon) => ECHELONS.find((x) => x.value === e)?.label ?? e
export const echelonMark = (e: string) => ECHELONS.find((x) => x.value === e)?.mark ?? ''

type SymbolUnit = Pick<OrbatUnit, 'unit_type' | 'echelon' | 'affiliation' | 'headquarters'>

// The 15-letter code: S, frame, dimension, P (present), function (6 letters), HQ (11th), size (12th), ---
export function sidc(u: SymbolUnit): string {
  const type = UNIT_TYPES.find((x) => x.value === u.unit_type) ?? UNIT_TYPES[0]
  const frame = AFFILIATIONS.find((x) => x.value === u.affiliation)?.code ?? 'H'
  const echelon = ECHELONS.find((x) => x.value === u.echelon)?.code ?? '-'
  const [dimension, ...fn] = type.code
  // Ships have no unit sizes
  const size = dimension === 'S' ? '-' : echelon
  return `S${frame}${dimension}P${fn.join('')}${u.headquarters ? 'A' : '-'}${size}---`
}

// The symbol in the side's color. size = the frame's height in pixels.
function build(u: SymbolUnit, color: string, size: number) {
  return new ms.Symbol(sidc(u), {
    size,
    fillColor: color,
    colorMode: 'Light',
    outlineColor: 'rgba(255,255,255,0.9)',
    outlineWidth: 2,
  })
}

// A picture for HTML (the Forces panel, the admin): an SVG data URL
export function symbolUrl(u: SymbolUnit, color: string, size = 22): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(build(u, color, size).asSVG())}`
}

// A picture for the map: the canvas, its pixels and where the frame's center is (the unit's exact spot)
export function symbolCanvas(u: SymbolUnit, color: string, size = 26) {
  const symbol = build(u, color, size)
  const canvas = symbol.asCanvas(2) // drawn twice as big, shown at half size: sharp on high-density screens
  const anchor = symbol.getAnchor()
  const box = symbol.getSize()
  return { canvas, anchor, box }
}

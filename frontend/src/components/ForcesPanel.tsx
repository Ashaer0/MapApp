import { useState } from 'react'
import type { OrbatUnit } from '../types'
import { echelonLabel, symbolUrl, unitTypeLabel } from '../map/milsymbols'
import { countryName } from '../map/filters'

interface Props {
  units: OrbatUnit[] // the selected country's units (or all countries)
  allCountries: boolean
  onPick: (unit: OrbatUnit) => void // a unit with a place on the map was clicked: fly to it
}

// The Forces page of the side panel: each side's order of battle as a tree (army › division › brigade…)
export default function ForcesPanel({ units, allCountries, onPick }: Props) {
  const [closed, setClosed] = useState<Set<number>>(new Set()) // folded units
  const [search, setSearch] = useState('')

  if (units.length === 0) {
    return <p className="side-note">{allCountries ? 'No military units on the map yet.' : 'No military units for this country yet.'}</p>
  }

  // Sides, in the order of the list (country, then name)
  const sides = new Map<number, OrbatUnit[]>()
  for (const u of units) sides.set(u.side_id, [...(sides.get(u.side_id) ?? []), u])

  const childrenOf = (list: OrbatUnit[], id: number | null) => list.filter((u) => u.parent_id === id || (id === null && !list.some((p) => p.id === u.parent_id)))

  function toggle(id: number) {
    setClosed((old) => {
      const next = new Set(old)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const term = search.trim().toLowerCase()
  const matches = term ? units.filter((u) => `${u.name} ${u.short_name ?? ''} ${u.commander ?? ''}`.toLowerCase().includes(term)) : []

  function row(u: OrbatUnit, depth: number, list: OrbatUnit[]) {
    const kids = term ? [] : childrenOf(list, u.id)
    const open = !closed.has(u.id)
    const placed = u.lng !== null && u.lat !== null
    return (
      <li key={u.id}>
        <div className="forces-row" style={{ paddingInlineStart: 8 + depth * 14 }}>
          {kids.length > 0 ? (
            <button type="button" className="forces-fold" aria-expanded={open} aria-label={open ? 'Fold' : 'Unfold'} onClick={() => toggle(u.id)}>
              {open ? '▾' : '▸'}
            </button>
          ) : (
            <span className="forces-fold" />
          )}
          <img className="forces-symbol" src={symbolUrl(u, u.side_color, 18)} alt="" />
          <button
            type="button"
            className={placed ? 'forces-name' : 'forces-name off-map'}
            title={placed ? 'Show on the map' : 'Not placed on the map'}
            onClick={() => placed && onPick(u)}
            dir="auto"
          >
            {u.name}
            <span className="forces-kind">
              {[u.echelon !== 'none' ? echelonLabel(u.echelon) : '', unitTypeLabel(u.unit_type)].filter(Boolean).join(' · ')}
              {u.headquarters ? ' · HQ' : ''}
            </span>
          </button>
        </div>
        {kids.length > 0 && open && <ul>{kids.map((k) => row(k, depth + 1, list))}</ul>}
      </li>
    )
  }

  return (
    <div className="forces-panel">
      <input className="forces-search" type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search a unit or commander" />

      {term ? (
        matches.length === 0 ? (
          <p className="side-note">No unit is called that.</p>
        ) : (
          <ul className="forces-tree">{matches.map((u) => row(u, 0, units))}</ul>
        )
      ) : (
        [...sides.values()].map((list) => (
          <section key={list[0].side_id} className="forces-side">
            <h3 className="forces-side-name">
              <span className="side-dot" style={{ background: list[0].side_color }} />
              {list[0].side_name}
              {allCountries && <span className="forces-country">{countryName(list[0].country_code)}</span>}
              <span className="forces-count">{list.length}</span>
            </h3>
            <ul className="forces-tree">{childrenOf(list, null).map((u) => row(u, 0, list))}</ul>
          </section>
        ))
      )}
      <p className="side-note forces-note">Symbols follow NATO APP-6. Units and places are approximate.</p>
    </div>
  )
}

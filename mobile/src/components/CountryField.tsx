import { Select } from './ui'
import { useCountries } from '../lib/useCountries'

// Choose a country from the backend's list ("Yemen (YE)")
export default function CountryField({ value, onChange, label = 'Country' }: { value: string; onChange: (code: string) => void; label?: string }) {
  const countries = useCountries()
  return (
    <Select
      label={label}
      value={value || null}
      onChange={onChange}
      searchable
      options={countries.map((c) => ({ value: c.code, label: `${c.name_en} (${c.code})` }))}
    />
  )
}

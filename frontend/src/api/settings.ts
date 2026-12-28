// The site's settings (admins only): the email settings in Site → Email
import { api } from './client'

export interface EmailSettings {
  source: 'panel' | 'server' | 'none' // where the settings in use come from
  host: string
  port: number
  user: string
  has_password: boolean
  password_unreadable: boolean // saved before the server's JWT_SECRET changed: type it again
  from_name: string
  from_email: string
  site_url: string
  updated_at: string | null
  updated_by: string | null
}

// pass: undefined = keep the saved password, null = remove it
export interface EmailSettingsInput {
  host: string
  port: number
  user: string
  pass?: string | null
  from_name: string
  from_email: string
  site_url: string
}

export async function fetchEmailSettings(): Promise<EmailSettings> {
  const { data } = await api.get<EmailSettings>('/settings/email')
  return data
}

export async function saveEmailSettings(input: EmailSettingsInput): Promise<EmailSettings> {
  const { data } = await api.put<EmailSettings>('/settings/email', input)
  return data
}

export async function removeEmailSettings(): Promise<EmailSettings> {
  const { data } = await api.delete<EmailSettings>('/settings/email')
  return data
}

export async function sendTestEmail(input: EmailSettingsInput, to: string): Promise<void> {
  await api.post('/settings/email/test', { ...input, to })
}

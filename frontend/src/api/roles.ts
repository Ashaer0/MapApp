// What each role of the team may do (shown in the Users tab and My account)
import type { Role } from './client'

export const ROLE_INFO: { value: Role; label: string; can: string }[] = [
  { value: 'admin', label: 'Admin', can: 'Everything, including users and ads' },
  { value: 'editor', label: 'Editor', can: 'The map (events, bases, frontlines, forces, weapons, imports, history), community, articles and news' },
  { value: 'writer', label: 'Writer', can: 'Articles and news only' },
]

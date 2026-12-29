// Is a team member logged in on this phone, and with which role? The token itself lives in api/client.ts (secure storage).
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { loadToken, onTokenChange, setToken } from '../api/client'
import { fetchMe, login as apiLogin } from '../api/admin'
import type { Role } from './types'

interface Auth {
  ready: boolean // the saved login has been read
  loggedIn: boolean
  role: Role | null // null = not known yet (or logged out)
  can: (min: Role) => boolean // true if the role has at least the rights of `min`
  login: (username: string, password: string) => Promise<void>
  logout: () => Promise<void>
  refreshRole: () => void // asks the backend again (e.g. the first try had no connection)
}

const ROLES: Role[] = ['writer', 'editor', 'admin'] // from the fewest rights to the most

const AuthContext = createContext<Auth>({ ready: false, loggedIn: false, role: null, can: () => false, login: async () => {}, logout: async () => {}, refreshRole: () => {} })

export function AuthProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false)
  const [loggedIn, setLoggedIn] = useState(false)
  const [role, setRole] = useState<Role | null>(null)

  const refreshRole = () => {
    fetchMe()
      .then((me) => setRole(me.role))
      .catch(() => {})
  }

  useEffect(() => {
    const off = onTokenChange((t) => {
      setLoggedIn(t !== null)
      if (t === null) setRole(null)
    })
    // A saved login: ask the backend for the role (it may have changed since)
    loadToken()
      .then(async (t) => {
        if (t) setRole((await fetchMe()).role)
      })
      .catch(() => {})
      .finally(() => setReady(true))
    return off
  }, [])

  return (
    <AuthContext.Provider
      value={{
        ready,
        loggedIn,
        role,
        can: (min) => role !== null && ROLES.indexOf(role) >= ROLES.indexOf(min),
        login: async (username, password) => {
          const r = await apiLogin(username, password)
          setRole(r.role)
          await setToken(r.token)
        },
        logout: () => setToken(null),
        refreshRole,
      }}
    >
      {children}
    </AuthContext.Provider>
  )
}

export const useAuth = () => useContext(AuthContext)

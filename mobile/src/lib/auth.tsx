// Is an admin logged in on this phone? The token itself lives in api/client.ts (secure storage).
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { loadToken, onTokenChange, setToken } from '../api/client'
import { login as apiLogin } from '../api/admin'

interface Auth {
  ready: boolean // the saved login has been read
  loggedIn: boolean
  login: (username: string, password: string) => Promise<void>
  logout: () => Promise<void>
}

const AuthContext = createContext<Auth>({ ready: false, loggedIn: false, login: async () => {}, logout: async () => {} })

export function AuthProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false)
  const [loggedIn, setLoggedIn] = useState(false)

  useEffect(() => {
    const off = onTokenChange((t) => setLoggedIn(t !== null))
    loadToken().finally(() => setReady(true))
    return off
  }, [])

  return (
    <AuthContext.Provider
      value={{
        ready,
        loggedIn,
        login: async (username, password) => setToken(await apiLogin(username, password)),
        logout: () => setToken(null),
      }}
    >
      {children}
    </AuthContext.Provider>
  )
}

export const useAuth = () => useContext(AuthContext)

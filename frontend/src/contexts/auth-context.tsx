import { createClient, type Session, type SupabaseClient } from "@supabase/supabase-js"
import {
  createContext,
  type PropsWithChildren,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react"

import type { Database } from "@/types/database"
import type { PublicConfig } from "@/types/api"

type AuthContextValue = {
  client: SupabaseClient<Database> | null
  session: Session | null
  loading: boolean
  config: PublicConfig | null
  error: string | null
  signIn: (email: string, password: string) => Promise<void>
  signOut: () => Promise<void>
}

const AuthContext = createContext<AuthContextValue | null>(null)

export function AuthProvider({ children }: PropsWithChildren) {
  const [client, setClient] = useState<SupabaseClient<Database> | null>(null)
  const [session, setSession] = useState<Session | null>(null)
  const [config, setConfig] = useState<PublicConfig | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    let unsubscribe: (() => void) | undefined
    void (async () => {
      try {
        const response = await fetch("/api/config", { cache: "no-store" })
        if (!response.ok) throw new Error("Configuração local indisponível.")
        const runtimeConfig = (await response.json()) as PublicConfig
        const supabase = createClient<Database>(
          runtimeConfig.supabaseUrl,
          runtimeConfig.supabasePublishableKey,
          {
            auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
          },
        )
        const { data } = await supabase.auth.getSession()
        if (!active) return
        setConfig(runtimeConfig)
        setClient(supabase)
        setSession(data.session)
        const listener = supabase.auth.onAuthStateChange((_event, nextSession) => {
          setSession(nextSession)
        })
        unsubscribe = () => listener.data.subscription.unsubscribe()
      } catch (cause) {
        if (active) setError(cause instanceof Error ? cause.message : "Falha ao iniciar o aplicativo.")
      } finally {
        if (active) setLoading(false)
      }
    })()
    return () => {
      active = false
      unsubscribe?.()
    }
  }, [])

  const value = useMemo<AuthContextValue>(
    () => ({
      client,
      session,
      loading,
      config,
      error,
      signIn: async (email, password) => {
        if (!client) throw new Error("Cliente de autenticação ainda não está pronto.")
        const { error: authError } = await client.auth.signInWithPassword({ email, password })
        if (authError) throw authError
      },
      signOut: async () => {
        if (client) await client.auth.signOut()
      },
    }),
    [client, session, loading, config, error],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const context = useContext(AuthContext)
  if (!context) throw new Error("useAuth deve ser usado dentro de AuthProvider")
  return context
}

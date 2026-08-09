import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { DatabaseZap, LoaderCircle } from "lucide-react"
import { lazy, Suspense, useState } from "react"
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom"
import { Toaster } from "sonner"

import { AppShell } from "@/components/app-shell"
import { LoginScreen } from "@/components/login-screen"
import { TooltipProvider } from "@/components/ui/tooltip"
import { AuthProvider, useAuth } from "@/contexts/auth-context"
import { ThemeProvider } from "@/contexts/theme-context"
const UploadPage = lazy(() => import("@/pages/upload-page").then((module) => ({ default: module.UploadPage })))
const HistoryPage = lazy(() => import("@/pages/history-page").then((module) => ({ default: module.HistoryPage })))
const LedgerPage = lazy(() => import("@/pages/ledger-page").then((module) => ({ default: module.LedgerPage })))

function ApplicationRoutes() {
  const { session, loading } = useAuth()
  if (loading) {
    return (
      <main className="grid min-h-svh place-items-center bg-[#07111f] text-white">
        <div className="text-center">
          <div className="mx-auto grid size-13 place-items-center rounded-2xl border border-cyan-300/20 bg-cyan-300/10">
            <DatabaseZap className="size-6 text-cyan-300" />
          </div>
          <div className="mt-5 flex items-center gap-2 text-sm text-slate-300">
            <LoaderCircle className="size-4 animate-spin" /> Preparando o workspace…
          </div>
        </div>
      </main>
    )
  }
  if (!session) return <LoginScreen />
  return (
    <Suspense fallback={<PageLoader />}>
      <Routes>
        <Route element={<AppShell />}>
          <Route index element={<Navigate to="/upload" replace />} />
          <Route path="upload" element={<UploadPage />} />
          <Route path="history" element={<HistoryPage />} />
          <Route path="ledger" element={<LedgerPage />} />
          <Route path="*" element={<Navigate to="/upload" replace />} />
        </Route>
      </Routes>
    </Suspense>
  )
}

function PageLoader() {
  return (
    <div className="grid min-h-[70svh] place-items-center">
      <div className="flex items-center gap-2 text-sm text-muted-foreground">
        <LoaderCircle className="size-4 animate-spin" /> Carregando tela…
      </div>
    </div>
  )
}

export default function App() {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: { retry: 1, refetchOnWindowFocus: false },
          mutations: { retry: 0 },
        },
      }),
  )
  return (
    <ThemeProvider>
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <TooltipProvider>
            <BrowserRouter>
              <ApplicationRoutes />
            </BrowserRouter>
            <Toaster richColors position="top-right" closeButton />
          </TooltipProvider>
        </AuthProvider>
      </QueryClientProvider>
    </ThemeProvider>
  )
}

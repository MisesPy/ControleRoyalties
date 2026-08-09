import { useState, type FormEvent } from "react"
import { ArrowRight, Check, DatabaseZap, FileCheck2, LockKeyhole, ShieldCheck } from "lucide-react"

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { useAuth } from "@/contexts/auth-context"

export function LoginScreen() {
  const { signIn, error: bootstrapError } = useAuth()
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function submit(event: FormEvent) {
    event.preventDefault()
    setSubmitting(true)
    setError(null)
    try {
      await signIn(email.trim(), password)
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : "Credenciais inválidas."
      setError(message.includes("Invalid login") ? "E-mail ou senha incorretos." : message)
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <main className="relative grid min-h-svh overflow-hidden bg-[#07111f] lg:grid-cols-[1.08fr_.92fr]">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_12%_18%,rgba(25,187,181,.22),transparent_34%),radial-gradient(circle_at_84%_78%,rgba(50,118,236,.2),transparent_30%)]" />
      <section className="relative hidden min-h-svh flex-col justify-between border-r border-white/10 p-12 text-white lg:flex xl:p-16">
        <div className="flex items-center gap-3">
          <div className="grid size-10 place-items-center rounded-xl border border-cyan-300/30 bg-cyan-300/10 shadow-[0_0_30px_rgba(34,211,238,.15)]">
            <DatabaseZap className="size-5 text-cyan-300" />
          </div>
          <div>
            <p className="text-sm font-semibold tracking-[.18em] text-cyan-200/90 uppercase">Razão Cloud</p>
            <p className="text-xs text-slate-400">Ledger ingestion workspace</p>
          </div>
        </div>

        <div className="max-w-2xl">
          <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-3 py-1.5 text-xs text-slate-300 backdrop-blur">
            <ShieldCheck className="size-3.5 text-emerald-300" />
            Validação contábil antes da nuvem
          </div>
          <h1 className="max-w-xl text-5xl leading-[1.03] font-semibold tracking-[-.045em] text-balance xl:text-6xl">
            Da planilha bruta a um Razão confiável e pesquisável.
          </h1>
          <p className="mt-6 max-w-xl text-base leading-7 text-slate-300">
            Leia todas as abas, reconcilie saldos e preserve cada linha de origem antes de publicar uma nova versão no Supabase.
          </p>
          <div className="mt-10 grid max-w-xl gap-3 sm:grid-cols-3">
            {[
              ["63 mil+", "lançamentos validados"],
              ["RLS", "isolamento por usuário"],
              ["100%", "rastreável à origem"],
            ].map(([value, label]) => (
              <div key={label} className="rounded-2xl border border-white/10 bg-white/[.045] p-4 backdrop-blur-sm">
                <p className="text-xl font-semibold tracking-tight text-white">{value}</p>
                <p className="mt-1 text-xs leading-5 text-slate-400">{label}</p>
              </div>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap gap-x-6 gap-y-2 text-xs text-slate-400">
          {["Arquivo original preservado", "Versões comparáveis", "Sem chave privilegiada"].map((item) => (
            <span key={item} className="inline-flex items-center gap-2">
              <Check className="size-3 text-cyan-300" /> {item}
            </span>
          ))}
        </div>
      </section>

      <section className="relative flex min-h-svh items-center justify-center px-5 py-10 sm:px-10">
        <div className="w-full max-w-md">
          <div className="mb-8 flex items-center gap-3 text-white lg:hidden">
            <div className="grid size-10 place-items-center rounded-xl bg-cyan-300/10">
              <DatabaseZap className="size-5 text-cyan-300" />
            </div>
            <div>
              <p className="font-semibold">Razão Cloud</p>
              <p className="text-xs text-slate-400">Importação contábil segura</p>
            </div>
          </div>
          <Card className="border-white/10 bg-white/[.97] shadow-2xl shadow-black/30 dark:bg-slate-950/95">
            <CardHeader className="space-y-3 px-7 pt-7">
              <div className="grid size-10 place-items-center rounded-xl bg-primary/8 text-primary">
                <LockKeyhole className="size-5" />
              </div>
              <div>
                <CardTitle className="text-2xl tracking-tight">Acesse seu workspace</CardTitle>
                <CardDescription className="mt-2 leading-6">
                  Entre com o usuário criado pelo administrador no Supabase.
                </CardDescription>
              </div>
            </CardHeader>
            <CardContent className="px-7 pb-7">
              {(error || bootstrapError) && (
                <Alert variant="destructive" className="mb-5">
                  <AlertTitle>Não foi possível entrar</AlertTitle>
                  <AlertDescription>{error || bootstrapError}</AlertDescription>
                </Alert>
              )}
              <form onSubmit={submit} className="space-y-5">
                <div className="space-y-2">
                  <Label htmlFor="email">E-mail</Label>
                  <Input
                    id="email"
                    type="email"
                    autoComplete="email"
                    placeholder="voce@empresa.com.br"
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                    required
                    className="h-11"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="password">Senha</Label>
                  <Input
                    id="password"
                    type="password"
                    autoComplete="current-password"
                    placeholder="••••••••••••"
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    required
                    className="h-11"
                  />
                </div>
                <Button type="submit" size="lg" className="h-11 w-full" disabled={submitting}>
                  {submitting ? "Validando acesso…" : "Entrar no workspace"}
                  {!submitting && <ArrowRight data-icon="inline-end" />}
                </Button>
              </form>
              <div className="mt-6 flex items-start gap-3 rounded-xl border bg-muted/35 p-3.5 text-xs leading-5 text-muted-foreground">
                <FileCheck2 className="mt-0.5 size-4 shrink-0 text-emerald-600" />
                Não há cadastro público. Seus dados e arquivos ficam protegidos por políticas de acesso do proprietário.
              </div>
            </CardContent>
          </Card>
        </div>
      </section>
    </main>
  )
}

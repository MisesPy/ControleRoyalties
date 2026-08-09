import { useQueryClient } from "@tanstack/react-query"
import {
  ArrowRight,
  Building2,
  CalendarRange,
  Check,
  CircleAlert,
  CloudUpload,
  FileSpreadsheet,
  Layers3,
  ReceiptText,
  RotateCcw,
  Scale,
  ShieldCheck,
  Tags,
  UploadCloud,
  WalletCards,
  X,
} from "lucide-react"
import { useEffect, useRef, useState } from "react"
import { Link } from "react-router-dom"
import { toast } from "sonner"

import { StatusBadge } from "@/components/status-badge"
import { ImportReviewPanel } from "@/components/import-review-panel"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button, buttonVariants } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Progress } from "@/components/ui/progress"
import { Separator } from "@/components/ui/separator"
import { useAuth } from "@/contexts/auth-context"
import { formatBytes, formatCurrency, formatNumber, formatPeriod } from "@/lib/format"
import { streamImportJob, uploadImport } from "@/lib/api"
import { cn } from "@/lib/utils"
import type { ImportComparison, ImportJob } from "@/types/api"

const stages = [
  { label: "Recebido", description: "Hash SHA-256" },
  { label: "Parseado", description: "Todas as abas" },
  { label: "Validado", description: "Regras contábeis" },
  { label: "Enviado", description: "Original privado" },
  { label: "Revisado", description: "Decisão / publicação" },
]

function stageIndex(job: ImportJob | null) {
  if (!job) return 0
  if (["ready", "reused"].includes(job.stage)) return 5
  if (job.status === "awaiting_review") return 4
  if (job.status === "loading") return 4
  if (job.status === "uploading") return 3
  if (job.status === "validating") return 2
  if (job.status === "parsing") return job.progress > 60 ? 2 : 1
  return 0
}

export function UploadPage() {
  const { session, config } = useAuth()
  const queryClient = useQueryClient()
  const inputRef = useRef<HTMLInputElement>(null)
  const abortRef = useRef<AbortController | null>(null)
  const [file, setFile] = useState<File | null>(null)
  const [dragging, setDragging] = useState(false)
  const [job, setJob] = useState<ImportJob | null>(null)
  const [sending, setSending] = useState(false)

  useEffect(() => () => abortRef.current?.abort(), [])

  function choose(nextFile?: File) {
    if (!nextFile) return
    if (!/\.xlsx?$/i.test(nextFile.name)) {
      toast.error("Formato não suportado", { description: "Selecione um arquivo .xls ou .xlsx." })
      return
    }
    if (config && nextFile.size > config.maxUploadMb * 1024 * 1024) {
      toast.error("Arquivo acima do limite", { description: `O máximo permitido é ${config.maxUploadMb} MB.` })
      return
    }
    setFile(nextFile)
    setJob(null)
  }

  async function processFile() {
    if (!file || !session) return
    setSending(true)
    try {
      const created = await uploadImport(session.access_token, file)
      setJob(created)
      const controller = new AbortController()
      abortRef.current = controller
      await streamImportJob(
        session.access_token,
        created.job_id,
        (nextJob) => {
          setJob(nextJob)
          if (["awaiting_review", "ready", "declined", "rejected", "failed"].includes(nextJob.status)) {
            void queryClient.invalidateQueries({ queryKey: ["imports"] })
          }
        },
        controller.signal,
      )
    } catch (cause) {
      if (cause instanceof DOMException && cause.name === "AbortError") return
      toast.error("Importação interrompida", {
        description: cause instanceof Error ? cause.message : "Não foi possível iniciar o processamento.",
      })
    } finally {
      setSending(false)
    }
  }

  const summary = job?.summary
  const terminal = job && ["awaiting_review", "ready", "declined", "rejected", "failed"].includes(job.status)
  const currentStage = stageIndex(job)
  const comparison = (job?.details.comparison ?? {}) as ImportComparison

  return (
    <div className="mx-auto w-full max-w-[1440px] px-4 py-7 sm:px-7 lg:px-10 lg:py-9">
      <header className="mb-7 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <div className="mb-2 flex items-center gap-2 text-xs font-semibold tracking-[.14em] text-primary uppercase">
            <ShieldCheck className="size-3.5" /> Entrada controlada
          </div>
          <h1 className="text-3xl font-semibold tracking-[-.035em] sm:text-4xl">Nova importação</h1>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">
            O arquivo é analisado localmente. Somente versões aprovadas e conciliadas chegam ao seu banco.
          </p>
        </div>
        <Badge variant="outline" className="h-7 gap-2 self-start bg-background sm:self-auto">
          <span className="size-1.5 rounded-full bg-emerald-500" /> Supabase protegido por RLS
        </Badge>
      </header>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.12fr)_minmax(380px,.88fr)]">
        <div className="space-y-6">
          <Card className="overflow-hidden border-border/80 shadow-sm">
            <CardHeader className="border-b bg-muted/20">
              <CardTitle className="flex items-center gap-2.5 text-lg">
                <UploadCloud className="size-5 text-primary" /> Arquivo do Razão
              </CardTitle>
              <CardDescription>Uma ou várias abas serão tratadas como uma sequência única.</CardDescription>
            </CardHeader>
            <CardContent className="p-5 sm:p-6">
              <div
                role="button"
                tabIndex={0}
                aria-label="Selecionar arquivo do Razão"
                onClick={() => inputRef.current?.click()}
                onKeyDown={(event) => {
                  if (event.key === "Enter" || event.key === " ") inputRef.current?.click()
                }}
                onDragOver={(event) => {
                  event.preventDefault()
                  setDragging(true)
                }}
                onDragLeave={() => setDragging(false)}
                onDrop={(event) => {
                  event.preventDefault()
                  setDragging(false)
                  choose(event.dataTransfer.files[0])
                }}
                className={cn(
                  "group relative grid min-h-64 cursor-pointer place-items-center overflow-hidden rounded-2xl border-2 border-dashed p-8 text-center outline-none transition-all focus-visible:ring-3 focus-visible:ring-ring/40",
                  dragging
                    ? "border-primary bg-primary/6 shadow-[inset_0_0_0_1px_var(--color-primary)]"
                    : "border-border bg-[linear-gradient(145deg,var(--color-muted)/.45,transparent)] hover:border-primary/50 hover:bg-primary/[.035]",
                )}
              >
                <input
                  ref={inputRef}
                  type="file"
                  accept=".xls,.xlsx,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                  className="sr-only"
                  onChange={(event) => choose(event.target.files?.[0])}
                />
                <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_-10%,color-mix(in_oklch,var(--primary)_12%,transparent),transparent_45%)] opacity-0 transition-opacity group-hover:opacity-100" />
                {file ? (
                  <div className="relative w-full max-w-lg">
                    <div className="mx-auto grid size-15 place-items-center rounded-2xl bg-primary/10 text-primary ring-1 ring-primary/15">
                      <FileSpreadsheet className="size-7" />
                    </div>
                    <p className="mt-4 truncate text-base font-semibold">{file.name}</p>
                    <p className="mt-1 text-sm text-muted-foreground">{formatBytes(file.size)} · pronto para validar</p>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="pointer-events-auto mt-4"
                      onClick={(event) => {
                        event.stopPropagation()
                        setFile(null)
                        setJob(null)
                      }}
                    >
                      <X /> Remover arquivo
                    </Button>
                  </div>
                ) : (
                  <div className="relative max-w-md">
                    <div className="mx-auto grid size-15 place-items-center rounded-2xl border bg-background text-primary shadow-sm transition-transform group-hover:-translate-y-1">
                      <CloudUpload className="size-7" />
                    </div>
                    <p className="mt-5 text-base font-semibold">Arraste o arquivo aqui</p>
                    <p className="mt-1.5 text-sm leading-6 text-muted-foreground">
                      ou clique para escolher um <strong className="font-medium text-foreground">.xls</strong> ou{" "}
                      <strong className="font-medium text-foreground">.xlsx</strong>
                    </p>
                    <p className="mt-4 text-xs text-muted-foreground">Limite local: {config?.maxUploadMb ?? 250} MB</p>
                  </div>
                )}
              </div>
              <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-xs leading-5 text-muted-foreground">
                  “C. Result.” é obrigatório. Débitos e créditos devem conciliar em até R$ 0,01.
                </p>
                <Button
                  size="lg"
                  className="h-10 shrink-0 px-4"
                  disabled={!file || sending || (!!job && !terminal)}
                  onClick={() => void processFile()}
                >
                  {sending || (job && !terminal) ? "Processando…" : "Validar e importar"}
                  <ArrowRight data-icon="inline-end" />
                </Button>
              </div>
            </CardContent>
          </Card>

          {job && (
            <Card className="overflow-hidden border-border/80 shadow-sm">
              <CardHeader className="flex flex-row items-start justify-between gap-4 border-b bg-muted/20">
                <div>
                  <CardTitle className="text-lg">Pipeline da importação</CardTitle>
                  <CardDescription className="mt-1">{job.message}</CardDescription>
                </div>
                <StatusBadge status={job.status} />
              </CardHeader>
              <CardContent className="p-5 sm:p-6">
                <div className="mb-6 flex items-center gap-3">
                  <Progress value={job.progress} className="h-2 flex-1" />
                  <span className="w-12 text-right text-sm font-semibold tabular-nums">{Math.round(job.progress)}%</span>
                </div>
                <div className="grid grid-cols-5 gap-1">
                  {stages.map((stage, index) => {
                    const complete = currentStage > index
                    const active = currentStage === index && !terminal
                    return (
                      <div key={stage.label} className="relative text-center">
                        {index > 0 && (
                          <div className={cn("absolute top-3 right-1/2 h-px w-full", complete ? "bg-primary" : "bg-border")} />
                        )}
                        <div
                          className={cn(
                            "relative mx-auto grid size-6 place-items-center rounded-full border bg-background text-[10px] font-semibold",
                            complete && "border-primary bg-primary text-primary-foreground",
                            active && "border-primary text-primary ring-4 ring-primary/10",
                          )}
                        >
                          {complete ? <Check className="size-3" /> : index + 1}
                        </div>
                        <p className="mt-2 text-[11px] font-medium sm:text-xs">{stage.label}</p>
                        <p className="mt-0.5 hidden text-[10px] text-muted-foreground sm:block">{stage.description}</p>
                      </div>
                    )
                  })}
                </div>
              </CardContent>
            </Card>
          )}

          {job?.status === "rejected" && (
            <Alert className="border-amber-300 bg-amber-50/70 text-amber-950 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-100">
              <CircleAlert className="text-amber-600" />
              <AlertTitle>Arquivo rejeitado sem gravação contábil</AlertTitle>
              <AlertDescription className="mt-2 space-y-2">
                {job.issues.slice(0, 8).map((issue) => (
                  <p key={`${issue.code}-${issue.sheet_name}-${issue.source_row}`}>• {issue.message}</p>
                ))}
              </AlertDescription>
            </Alert>
          )}

          {job?.status === "failed" && (
            <Alert variant="destructive">
              <CircleAlert />
              <AlertTitle>A carga foi interrompida</AlertTitle>
              <AlertDescription>{job.message} Nenhuma linha parcial aparece na consulta.</AlertDescription>
            </Alert>
          )}

          {job?.status === "declined" && (
            <Alert>
              <CircleAlert />
              <AlertTitle>Nova versão mantida apenas para auditoria</AlertTitle>
              <AlertDescription>A versão contábil anterior continua ativa e este arquivo não aparece na consulta.</AlertDescription>
            </Alert>
          )}

          {job?.status === "awaiting_review" && job.import_id && (
            <ImportReviewPanel
              importId={job.import_id}
              comparison={comparison}
              onResolved={(record) => {
                setJob((current) => current ? {
                  ...current,
                  status: record.status,
                  stage: record.status,
                  message: record.status === "ready"
                    ? "Nova versão aprovada e publicada com sucesso."
                    : "Nova versão recusada; a versão atual foi mantida.",
                  details: { ...current.details, comparison: record.comparison },
                } : current)
              }}
            />
          )}
        </div>

        <aside className="space-y-6">
          <Card className="border-border/80 shadow-sm xl:sticky xl:top-7">
            <CardHeader>
              <CardTitle className="text-lg">Resumo da validação</CardTitle>
              <CardDescription>
                {summary ? "Métricas extraídas diretamente do arquivo." : "Será preenchido após a leitura local."}
              </CardDescription>
            </CardHeader>
            <CardContent>
              {summary ? (
                <div className="space-y-5">
                  <div className="rounded-2xl border bg-muted/25 p-4">
                    <div className="flex items-start gap-3">
                      <div className="grid size-9 shrink-0 place-items-center rounded-xl bg-primary/9 text-primary">
                        <Building2 className="size-4" />
                      </div>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold">{summary.company_name || "Empresa não identificada"}</p>
                        <p className="mt-1 text-xs text-muted-foreground">CNPJ {summary.cnpj || "—"}</p>
                      </div>
                    </div>
                    <Separator className="my-4" />
                    <div className="flex items-center gap-2 text-xs text-muted-foreground">
                      <CalendarRange className="size-3.5" /> {formatPeriod(summary.period_start, summary.period_end)}
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    {[
                      [Layers3, "Abas", formatNumber(summary.sheet_count)],
                      [WalletCards, "Contas", formatNumber(summary.account_count)],
                      [ReceiptText, "Lançamentos", formatNumber(summary.transaction_count)],
                      [Tags, "Centros", formatNumber(summary.result_center_count)],
                    ].map(([Icon, label, value]) => {
                      const MetricIcon = Icon as typeof Layers3
                      return (
                        <div key={String(label)} className="rounded-xl border p-3.5">
                          <MetricIcon className="size-4 text-muted-foreground" />
                          <p className="mt-3 text-lg font-semibold tracking-tight tabular-nums">{String(value)}</p>
                          <p className="text-[11px] text-muted-foreground">{String(label)}</p>
                        </div>
                      )
                    })}
                  </div>
                  <div className="space-y-3 rounded-2xl bg-[#07111f] p-4 text-white dark:border dark:border-white/10">
                    <div className="flex items-center justify-between gap-4">
                      <span className="text-xs text-slate-400">Débitos</span>
                      <strong className="text-sm tabular-nums">{formatCurrency(summary.debit_total)}</strong>
                    </div>
                    <div className="flex items-center justify-between gap-4">
                      <span className="text-xs text-slate-400">Créditos</span>
                      <strong className="text-sm tabular-nums">{formatCurrency(summary.credit_total)}</strong>
                    </div>
                    <Separator className="bg-white/10" />
                    <div className="flex items-center justify-between gap-4">
                      <span className="inline-flex items-center gap-1.5 text-xs text-slate-300">
                        <Scale className="size-3.5" /> Diferença
                      </span>
                      <strong
                        className={cn(
                          "text-sm tabular-nums",
                          Number(summary.debit_credit_delta) === 0 ? "text-emerald-300" : "text-amber-300",
                        )}
                      >
                        {formatCurrency(summary.debit_credit_delta)}
                      </strong>
                    </div>
                  </div>
                  {job?.status === "ready" && (
                    <div className="space-y-2">
                      <Link to={`/ledger?import_id=${job.import_id}`} className={cn(buttonVariants(), "w-full")}>
                        Consultar esta versão <ArrowRight />
                      </Link>
                      <Button
                        variant="ghost"
                        className="w-full"
                        onClick={() => {
                          setFile(null)
                          setJob(null)
                        }}
                      >
                        <RotateCcw /> Importar outro arquivo
                      </Button>
                    </div>
                  )}
                </div>
              ) : (
                <div className="grid min-h-80 place-items-center rounded-2xl border border-dashed bg-muted/15 p-8 text-center">
                  <div>
                    <div className="mx-auto grid size-12 place-items-center rounded-2xl border bg-background text-muted-foreground">
                      <FileSpreadsheet className="size-5" />
                    </div>
                    <p className="mt-4 text-sm font-medium">Aguardando arquivo</p>
                    <p className="mt-1 text-xs leading-5 text-muted-foreground">
                      Empresa, período, totais e dimensões aparecerão aqui.
                    </p>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>
        </aside>
      </div>
    </div>
  )
}

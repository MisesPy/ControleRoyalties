import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import {
  ArrowDownToLine,
  ArrowRight,
  CheckCircle2,
  CircleAlert,
  Clock3,
  Database,
  FileClock,
  FileSpreadsheet,
  GitCompareArrows,
  Layers3,
  RefreshCw,
  Rows3,
  ShieldCheck,
} from "lucide-react"
import { useState } from "react"
import { toast } from "sonner"

import { StatusBadge } from "@/components/status-badge"
import { ImportReviewPanel } from "@/components/import-review-panel"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Separator } from "@/components/ui/separator"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet"
import { Skeleton } from "@/components/ui/skeleton"
import { useAuth } from "@/contexts/auth-context"
import { activateImport, fetchImportDetails, fetchImports } from "@/lib/api"
import {
  formatBytes,
  formatCurrency,
  formatDateTime,
  formatNumber,
  formatPeriod,
  shortHash,
} from "@/lib/format"
import { cn } from "@/lib/utils"
import type { ImportRecord } from "@/types/api"

export function HistoryPage() {
  const { session } = useAuth()
  const token = session!.access_token
  const queryClient = useQueryClient()
  const [selected, setSelected] = useState<ImportRecord | null>(null)

  const importsQuery = useQuery({
    queryKey: ["imports"],
    queryFn: () => fetchImports(token),
    staleTime: 15_000,
    refetchOnMount: "always",
  })
  const detailsQuery = useQuery({
    queryKey: ["import-details", selected?.id],
    queryFn: () => fetchImportDetails(token, selected!.id),
    enabled: selected !== null && selected.status === "ready",
  })
  const activateMutation = useMutation({
    mutationFn: (importId: number) => activateImport(token, importId),
    onSuccess: () => {
      toast.success("Versão ativada")
      void queryClient.invalidateQueries({ queryKey: ["imports"] })
    },
    onError: (cause) => toast.error("Não foi possível ativar", { description: cause.message }),
  })

  const imports = importsQuery.data ?? []
  const readyCount = imports.filter((item) => item.status === "ready").length
  const pendingCount = imports.filter((item) => item.status === "awaiting_review").length
  const totalRows = imports
    .filter((item) => item.status === "ready")
    .reduce((sum, item) => sum + Number(item.transaction_count), 0)
  const latest = imports[0]

  return (
    <div className="mx-auto w-full max-w-[1440px] px-4 py-7 sm:px-7 lg:px-10 lg:py-9">
      <header className="mb-7 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <div className="mb-2 flex items-center gap-2 text-xs font-semibold tracking-[.14em] text-primary uppercase">
            <FileClock className="size-3.5" /> Linha do tempo
          </div>
          <h1 className="text-3xl font-semibold tracking-[-.035em] sm:text-4xl">Histórico de versões</h1>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">
            Cada arquivo permanece isolado, auditável e comparável com a versão anterior do mesmo período.
          </p>
        </div>
        <Button variant="outline" onClick={() => void importsQuery.refetch()} disabled={importsQuery.isFetching}>
          <RefreshCw className={cn(importsQuery.isFetching && "animate-spin")} /> Atualizar
        </Button>
      </header>

      <section className="mb-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {[
          [Database, "Versões prontas", formatNumber(readyCount), "Snapshots publicados"],
          [GitCompareArrows, "Aguardando decisão", formatNumber(pendingCount), "Versão atual permanece ativa"],
          [Rows3, "Linhas versionadas", formatNumber(totalRows), "Soma das versões prontas"],
          [Clock3, "Última atividade", latest ? formatDateTime(latest.created_at) : "—", latest?.file_name ?? "Sem importações"],
        ].map(([Icon, label, value, note]) => {
          const MetricIcon = Icon as typeof Database
          return (
            <Card key={String(label)} className="border-border/80 shadow-xs">
              <CardContent className="flex items-start gap-4 p-5">
                <div className="grid size-10 shrink-0 place-items-center rounded-xl bg-primary/8 text-primary">
                  <MetricIcon className="size-4.5" />
                </div>
                <div className="min-w-0">
                  <p className="text-xs text-muted-foreground">{String(label)}</p>
                  <p className="mt-1 truncate text-xl font-semibold tracking-tight tabular-nums">{String(value)}</p>
                  <p className="mt-1 truncate text-[11px] text-muted-foreground">{String(note)}</p>
                </div>
              </CardContent>
            </Card>
          )
        })}
      </section>

      <Card className="overflow-hidden border-border/80 shadow-sm">
        <CardHeader className="border-b bg-muted/20 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle className="text-lg">Todas as importações</CardTitle>
            <CardDescription className="mt-1">Clique em uma linha para abrir o diagnóstico e as abas.</CardDescription>
          </div>
          <Badge variant="outline" className="mt-3 w-fit sm:mt-0">
            {imports.length} registro{imports.length === 1 ? "" : "s"}
          </Badge>
        </CardHeader>
        <CardContent className="p-0">
          {importsQuery.isLoading ? (
            <div className="space-y-3 p-5">
              {[1, 2, 3, 4].map((item) => (
                <Skeleton key={item} className="h-18 w-full rounded-xl" />
              ))}
            </div>
          ) : importsQuery.isError ? (
            <div className="grid min-h-72 place-items-center p-8 text-center">
              <div>
                <CircleAlert className="mx-auto size-8 text-destructive" />
                <p className="mt-3 font-medium">Não foi possível carregar o histórico</p>
                <p className="mt-1 text-sm text-muted-foreground">{importsQuery.error.message}</p>
              </div>
            </div>
          ) : imports.length === 0 ? (
            <div className="grid min-h-72 place-items-center p-8 text-center">
              <div>
                <FileSpreadsheet className="mx-auto size-9 text-muted-foreground" />
                <p className="mt-3 font-medium">Nenhuma importação ainda</p>
                <p className="mt-1 text-sm text-muted-foreground">Valide o primeiro arquivo para iniciar a linha do tempo.</p>
              </div>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[980px] text-left text-sm">
                <thead className="border-b bg-muted/25 text-[11px] font-semibold tracking-[.08em] text-muted-foreground uppercase">
                  <tr>
                    <th className="px-5 py-3.5">Versão / arquivo</th>
                    <th className="px-4 py-3.5">Empresa e período</th>
                    <th className="px-4 py-3.5 text-right">Lançamentos</th>
                    <th className="px-4 py-3.5 text-right">Total conciliado</th>
                    <th className="px-4 py-3.5">Status</th>
                    <th className="w-12 px-4 py-3.5" />
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {imports.map((item) => (
                    <tr
                      key={item.id}
                      tabIndex={0}
                      onClick={() => setSelected(item)}
                      onKeyDown={(event) => event.key === "Enter" && setSelected(item)}
                      className="cursor-pointer outline-none transition-colors hover:bg-muted/35 focus-visible:bg-primary/5"
                    >
                      <td className="px-5 py-4">
                        <div className="flex items-start gap-3">
                          <div className="grid size-9 shrink-0 place-items-center rounded-xl border bg-background text-muted-foreground">
                            <FileSpreadsheet className="size-4" />
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="font-semibold">v{item.version_number}</span>
                              {item.is_active && (
                                <Badge className="h-5 bg-emerald-600 px-1.5 text-[10px] text-white">ATIVA</Badge>
                              )}
                            </div>
                            <p className="mt-1 max-w-64 truncate text-xs text-muted-foreground">{item.file_name}</p>
                            <p className="mt-1 font-mono text-[10px] text-muted-foreground">{shortHash(item.file_sha256)}</p>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-4">
                        <p className="max-w-60 truncate font-medium">{item.company_name}</p>
                        <p className="mt-1 text-xs text-muted-foreground">{formatPeriod(item.period_start, item.period_end)}</p>
                      </td>
                      <td className="px-4 py-4 text-right font-medium tabular-nums">
                        {formatNumber(item.transaction_count)}
                        <p className="mt-1 text-xs font-normal text-muted-foreground">
                          {item.sheet_count} aba{item.sheet_count === 1 ? "" : "s"}
                        </p>
                      </td>
                      <td className="px-4 py-4 text-right font-medium tabular-nums">
                        {formatCurrency(item.debit_total)}
                        <p className="mt-1 text-xs font-normal text-emerald-600">Diferença {formatCurrency(item.debit_credit_delta)}</p>
                      </td>
                      <td className="px-4 py-4">
                        <StatusBadge status={item.status} />
                        <p className="mt-2 text-[11px] text-muted-foreground">{formatDateTime(item.created_at)}</p>
                      </td>
                      <td className="px-4 py-4">
                        <ArrowRight className="size-4 text-muted-foreground" />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      <Sheet open={selected !== null} onOpenChange={(open) => !open && setSelected(null)}>
        <SheetContent className="w-full gap-0 sm:max-w-5xl">
          {selected && (
            <>
              <SheetHeader className="border-b p-5 pr-12">
                <div className="mb-3 flex flex-wrap items-center gap-2">
                  <StatusBadge status={selected.status} />
                  {selected.is_active && <Badge className="bg-emerald-600 text-white">Versão ativa</Badge>}
                </div>
                <SheetTitle className="text-xl">Versão {selected.version_number}</SheetTitle>
                <SheetDescription className="mt-1 truncate">{selected.file_name}</SheetDescription>
              </SheetHeader>
              <ScrollArea className="min-h-0 flex-1">
                <div className="space-y-6 p-5">
                  <div className="grid grid-cols-2 gap-3">
                    {[
                      [Layers3, "Abas", selected.sheet_count],
                      [Rows3, "Lançamentos", formatNumber(selected.transaction_count)],
                      [Database, "Contas", selected.account_count],
                      [ShieldCheck, "Centros", selected.result_center_count],
                    ].map(([Icon, label, value]) => {
                      const MetricIcon = Icon as typeof Layers3
                      return (
                        <div key={String(label)} className="rounded-xl border p-3.5">
                          <MetricIcon className="size-4 text-muted-foreground" />
                          <p className="mt-3 font-semibold tabular-nums">{String(value)}</p>
                          <p className="text-[11px] text-muted-foreground">{String(label)}</p>
                        </div>
                      )
                    })}
                  </div>

                  <div className="space-y-3">
                    <h3 className="text-xs font-semibold tracking-[.12em] text-muted-foreground uppercase">Identificação</h3>
                    <div className="rounded-xl border">
                      {[
                        ["Empresa", selected.company_name],
                        ["CNPJ", selected.cnpj],
                        ["Período", formatPeriod(selected.period_start, selected.period_end)],
                        ["Arquivo", formatBytes(selected.file_size_bytes)],
                        ["SHA-256", selected.file_sha256],
                      ].map(([label, value], index) => (
                        <div
                          key={label}
                          className={cn("grid grid-cols-[92px_1fr] gap-3 px-4 py-3 text-xs", index > 0 && "border-t")}
                        >
                          <span className="text-muted-foreground">{label}</span>
                          <span className={cn("min-w-0 break-all font-medium", label === "SHA-256" && "font-mono text-[10px]")}>{value}</span>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="rounded-2xl bg-[#07111f] p-4 text-white">
                    <div className="flex items-center justify-between text-sm">
                      <span className="text-slate-400">Débitos</span>
                      <strong>{formatCurrency(selected.debit_total)}</strong>
                    </div>
                    <div className="mt-3 flex items-center justify-between text-sm">
                      <span className="text-slate-400">Créditos</span>
                      <strong>{formatCurrency(selected.credit_total)}</strong>
                    </div>
                    <Separator className="my-3 bg-white/10" />
                    <div className="flex items-center justify-between text-sm">
                      <span className="text-slate-300">Diferença</span>
                      <strong className="text-emerald-300">{formatCurrency(selected.debit_credit_delta)}</strong>
                    </div>
                  </div>

                  {selected.comparison?.has_previous && (
                    <div className="space-y-3">
                      <h3 className="flex items-center gap-2 text-xs font-semibold tracking-[.12em] text-muted-foreground uppercase">
                        <GitCompareArrows className="size-3.5" /> Comparação anterior
                      </h3>
                      <div className="grid grid-cols-3 gap-2">
                        {[
                          ["Núcleo igual", selected.comparison.core_match_count],
                          ["Texto alterado", selected.comparison.modified_count ?? selected.comparison.content_changed_estimate],
                          ["Novas linhas", selected.comparison.added_count ?? selected.comparison.added_rows],
                        ].map(([label, value]) => (
                          <div key={String(label)} className="rounded-xl border bg-muted/20 p-3 text-center">
                            <p className="text-base font-semibold tabular-nums">{formatNumber(Number(value ?? 0))}</p>
                            <p className="mt-1 text-[10px] leading-4 text-muted-foreground">{String(label)}</p>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {(selected.status === "awaiting_review" || selected.status === "declined") && (
                    <ImportReviewPanel
                      importId={selected.id}
                      comparison={selected.comparison}
                      allowDecision={selected.status === "awaiting_review"}
                      onResolved={(record) => {
                        setSelected(record)
                        void queryClient.invalidateQueries({ queryKey: ["imports"] })
                      }}
                    />
                  )}

                  {selected.status === "ready" && (
                    <div className="space-y-3">
                      <h3 className="text-xs font-semibold tracking-[.12em] text-muted-foreground uppercase">Abas processadas</h3>
                      {detailsQuery.isLoading ? (
                        <div className="space-y-2">
                          <Skeleton className="h-14" />
                          <Skeleton className="h-14" />
                        </div>
                      ) : (
                        <div className="divide-y rounded-xl border">
                          {detailsQuery.data?.sheets.map((sheet) => (
                            <div key={sheet.id} className="flex items-center justify-between gap-4 px-4 py-3">
                              <div className="min-w-0">
                                <p className="truncate text-sm font-medium">{sheet.sheet_name}</p>
                                <p className="mt-1 text-[11px] text-muted-foreground">{formatNumber(sheet.physical_row_count)} linhas físicas</p>
                              </div>
                              <span className="text-xs font-medium tabular-nums">{formatNumber(sheet.transaction_count)} lanç.</span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {selected.failure_message && (
                    <div className="rounded-xl border border-destructive/25 bg-destructive/5 p-4 text-sm text-destructive">
                      <div className="flex gap-2 font-medium"><CircleAlert className="size-4" /> Diagnóstico</div>
                      <p className="mt-2 text-xs leading-5">{selected.failure_message}</p>
                    </div>
                  )}
                </div>
              </ScrollArea>
              {selected.status !== "awaiting_review" && (
                <SheetFooter className="border-t bg-background p-4">
                  {selected.status === "ready" && !selected.is_active ? (
                    <Button
                      onClick={() => activateMutation.mutate(selected.id)}
                      disabled={activateMutation.isPending}
                    >
                      <CheckCircle2 /> {activateMutation.isPending ? "Ativando…" : "Ativar esta versão"}
                    </Button>
                  ) : (
                    <Button variant="outline" disabled>
                      <ArrowDownToLine /> {selected.is_active ? "Versão já ativa" : "Ação indisponível"}
                    </Button>
                  )}
                </SheetFooter>
              )}
            </>
          )}
        </SheetContent>
      </Sheet>
    </div>
  )
}

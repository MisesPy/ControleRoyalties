import { useInfiniteQuery, useMutation, useQueryClient } from "@tanstack/react-query"
import {
  AlertTriangle,
  ArrowDown,
  CheckCircle2,
  CircleMinus,
  CirclePlus,
  GitCompareArrows,
  LoaderCircle,
  PencilLine,
  ShieldAlert,
  XCircle,
} from "lucide-react"
import { useState } from "react"
import { toast } from "sonner"

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { useAuth } from "@/contexts/auth-context"
import { ApiError, fetchImportChanges, reviewImport } from "@/lib/api"
import { formatCurrency, formatDate, formatNumber, formatPeriod } from "@/lib/format"
import { cn } from "@/lib/utils"
import type {
  ImportChangeItem,
  ImportChangeType,
  ImportComparison,
  ImportRecord,
  LedgerChangeSnapshot,
} from "@/types/api"

type ReviewFilter = ImportChangeType | "all"

const filterOptions: Array<{
  value: ReviewFilter
  label: string
  countKey?: keyof ImportComparison
}> = [
  { value: "all", label: "Todas", countKey: "change_count" },
  { value: "modified", label: "Alteradas", countKey: "modified_count" },
  { value: "added", label: "Incluídas", countKey: "added_count" },
  { value: "removed", label: "Excluídas", countKey: "removed_count" },
]

const changeConfig: Record<
  ImportChangeType,
  { label: string; icon: typeof PencilLine; className: string }
> = {
  modified: {
    label: "Alterado",
    icon: PencilLine,
    className: "border-amber-300 bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300",
  },
  added: {
    label: "Incluído retroativamente",
    icon: CirclePlus,
    className: "border-sky-300 bg-sky-50 text-sky-800 dark:bg-sky-950/40 dark:text-sky-300",
  },
  removed: {
    label: "Excluído retroativamente",
    icon: CircleMinus,
    className: "border-rose-300 bg-rose-50 text-rose-800 dark:bg-rose-950/40 dark:text-rose-300",
  },
}

const fieldLabels: Record<string, string> = {
  posting_date: "Data",
  account_code: "Conta",
  batch_code: "Lote",
  journal_entry_code: "Lançamento",
  history: "Histórico",
  result_center_code: "Centro de resultado",
  debit: "Débito",
  credit: "Crédito",
}

function SnapshotCard({
  title,
  snapshot,
  changedFields,
  tone,
}: {
  title: string
  snapshot: LedgerChangeSnapshot | null
  changedFields: string[]
  tone: "before" | "after"
}) {
  if (!snapshot) {
    return (
      <div className="grid min-h-52 place-items-center rounded-xl border border-dashed bg-muted/15 p-5 text-center text-xs text-muted-foreground">
        Não existe linha correspondente nesta versão.
      </div>
    )
  }

  const fields = [
    ["posting_date", "Data", formatDate(snapshot.posting_date)],
    ["account_code", "Conta", `${snapshot.account_code} · ${snapshot.account_description}`],
    ["result_center_code", "Centro", snapshot.result_center_code],
    ["batch_code", "Lote / lançamento", `${snapshot.batch_code} / ${snapshot.journal_entry_code}`],
    ["history", "Histórico", snapshot.history_raw],
    ["debit", "Débito", formatCurrency(snapshot.debit)],
    ["credit", "Crédito", formatCurrency(snapshot.credit)],
  ]

  return (
    <div className="overflow-hidden rounded-xl border bg-background">
      <div
        className={cn(
          "border-b px-4 py-2.5 text-xs font-semibold",
          tone === "before"
            ? "bg-rose-50 text-rose-800 dark:bg-rose-950/30 dark:text-rose-300"
            : "bg-emerald-50 text-emerald-800 dark:bg-emerald-950/30 dark:text-emerald-300",
        )}
      >
        {title}
      </div>
      <dl className="divide-y text-xs">
        {fields.map(([key, label, value]) => {
          const relatedKeys = key === "batch_code" ? ["batch_code", "journal_entry_code"] : [key]
          const changed = relatedKeys.some((field) => changedFields.includes(field))
          return (
            <div
              key={key}
              className={cn(
                "grid grid-cols-[112px_minmax(0,1fr)] gap-3 px-4 py-2.5",
                changed && "bg-amber-50/70 dark:bg-amber-950/20",
              )}
            >
              <dt className="text-muted-foreground">{label}</dt>
              <dd className="min-w-0 break-words font-medium">{value}</dd>
            </div>
          )
        })}
      </dl>
      <div className="border-t bg-muted/20 px-4 py-2 text-[10px] text-muted-foreground">
        {snapshot.file_name} · {snapshot.sheet_name}, linha {formatNumber(snapshot.source_row)}
      </div>
    </div>
  )
}

function ChangeCard({ item }: { item: ImportChangeItem }) {
  const config = changeConfig[item.change_type]
  const Icon = config.icon
  return (
    <article className="overflow-hidden rounded-2xl border bg-card shadow-xs">
      <header className="flex flex-col gap-3 border-b bg-muted/15 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="outline" className={cn("gap-1.5", config.className)}>
            <Icon className="size-3.5" /> {config.label}
          </Badge>
          <span className="text-xs text-muted-foreground">
            {formatDate(item.effective_date)} · conta {item.account_code} · lançamento {item.journal_entry_code}
          </span>
        </div>
        {item.changed_fields.length > 0 && (
          <div className="flex flex-wrap gap-1">
            {item.changed_fields.map((field) => (
              <Badge key={field} variant="secondary" className="text-[10px]">
                {fieldLabels[field] ?? field}
              </Badge>
            ))}
          </div>
        )}
      </header>
      <div className="grid gap-3 p-4 lg:grid-cols-2">
        <SnapshotCard
          title="Versão atual"
          snapshot={item.before_data}
          changedFields={item.changed_fields}
          tone="before"
        />
        <SnapshotCard
          title="Nova versão"
          snapshot={item.after_data}
          changedFields={item.changed_fields}
          tone="after"
        />
      </div>
    </article>
  )
}

export function ImportReviewPanel({
  importId,
  comparison,
  allowDecision = true,
  onResolved,
}: {
  importId: number
  comparison: ImportComparison
  allowDecision?: boolean
  onResolved?: (record: ImportRecord) => void
}) {
  const { session } = useAuth()
  const token = session!.access_token
  const queryClient = useQueryClient()
  const [filter, setFilter] = useState<ReviewFilter>("all")

  const changesQuery = useInfiniteQuery({
    queryKey: ["import-changes", importId, filter],
    queryFn: ({ pageParam }) => fetchImportChanges(token, importId, filter, pageParam),
    initialPageParam: null as number | null,
    getNextPageParam: (lastPage) => lastPage.next_cursor ?? undefined,
  })
  const changes = changesQuery.data?.pages.flatMap((page) => page.items) ?? []
  const total = changesQuery.data?.pages[0]?.total ?? comparison.change_count ?? 0

  const reviewMutation = useMutation({
    mutationFn: (decision: "approve" | "decline") => reviewImport(token, importId, decision),
    onSuccess: (record) => {
      toast.success(
        record.status === "ready" ? "Nova versão aprovada e publicada" : "Nova versão recusada",
      )
      void queryClient.invalidateQueries({ queryKey: ["imports"] })
      void queryClient.invalidateQueries({ queryKey: ["import-changes", importId] })
      onResolved?.(record)
    },
    onError: (cause) => {
      if (cause instanceof ApiError && cause.status === 409) {
        void queryClient.invalidateQueries({ queryKey: ["imports"] })
        void queryClient.invalidateQueries({ queryKey: ["import-changes", importId] })
        toast.warning("A comparação foi atualizada", { description: cause.message })
        return
      }
      toast.error("Não foi possível registrar a decisão", {
        description: cause instanceof Error ? cause.message : "Tente novamente.",
      })
    },
  })

  function decide(decision: "approve" | "decline") {
    const question =
      decision === "approve"
        ? "Deseja substituir a versão contábil atual por este arquivo completo?"
        : "Deseja manter a versão atual e registrar este arquivo como recusado?"
    if (window.confirm(question)) reviewMutation.mutate(decision)
  }

  return (
    <Card className="overflow-hidden border-amber-300 shadow-sm dark:border-amber-800">
      <CardHeader className="border-b bg-amber-50/70 dark:bg-amber-950/25">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <CardTitle className="flex items-center gap-2 text-lg">
              <ShieldAlert className="size-5 text-amber-600" /> Alterações retroativas detectadas
            </CardTitle>
            <CardDescription className="mt-1 max-w-3xl">
              A versão atual continua ativa. Confira o que mudou antes de decidir pela substituição do arquivo completo.
            </CardDescription>
          </div>
          <Badge variant="outline" className="w-fit border-amber-300 bg-background">
            {formatNumber(Number(comparison.change_count ?? total))} diferenças
          </Badge>
        </div>
        {comparison.overlap_start && comparison.overlap_end && (
          <p className="mt-2 text-xs text-muted-foreground">
            Período protegido: {formatPeriod(comparison.overlap_start, comparison.overlap_end)}
          </p>
        )}
      </CardHeader>
      <CardContent className="space-y-5 p-4 sm:p-5">
        {comparison.review_stale && (
          <Alert className="border-sky-300 bg-sky-50/70 dark:border-sky-800 dark:bg-sky-950/30">
            <AlertTriangle />
            <AlertTitle>A referência mudou</AlertTitle>
            <AlertDescription>As diferenças foram recalculadas. Revise esta lista novamente antes de aprovar.</AlertDescription>
          </Alert>
        )}

        <div className="grid gap-2 sm:grid-cols-4">
          {filterOptions.map((option) => {
            const count = option.countKey ? Number(comparison[option.countKey] ?? 0) : 0
            return (
              <Button
                key={option.value}
                type="button"
                variant={filter === option.value ? "default" : "outline"}
                className="justify-between"
                onClick={() => setFilter(option.value)}
              >
                {option.label}
                <Badge variant={filter === option.value ? "secondary" : "outline"}>{formatNumber(count)}</Badge>
              </Button>
            )
          })}
        </div>

        {Number(comparison.derived_only_count ?? 0) > 0 && (
          <p className="text-xs leading-5 text-muted-foreground">
            {formatNumber(Number(comparison.derived_only_count))} diferenças apenas de saldo acumulado/natureza foram auditadas e não exigem decisão.
          </p>
        )}

        {changesQuery.isLoading ? (
          <div className="space-y-3">
            <Skeleton className="h-64 rounded-2xl" />
            <Skeleton className="h-64 rounded-2xl" />
          </div>
        ) : changesQuery.isError ? (
          <Alert variant="destructive">
            <XCircle />
            <AlertTitle>Não foi possível carregar as diferenças</AlertTitle>
            <AlertDescription>{changesQuery.error.message}</AlertDescription>
          </Alert>
        ) : changes.length === 0 ? (
          <div className="grid min-h-40 place-items-center rounded-2xl border border-dashed p-6 text-center">
            <div>
              <GitCompareArrows className="mx-auto size-7 text-muted-foreground" />
              <p className="mt-3 text-sm font-medium">Nenhuma diferença neste filtro</p>
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            {changes.map((item) => <ChangeCard key={item.id} item={item} />)}
          </div>
        )}

        {changesQuery.hasNextPage && (
          <Button
            variant="outline"
            className="w-full"
            disabled={changesQuery.isFetchingNextPage}
            onClick={() => void changesQuery.fetchNextPage()}
          >
            {changesQuery.isFetchingNextPage ? <LoaderCircle className="animate-spin" /> : <ArrowDown />}
            {changesQuery.isFetchingNextPage ? "Carregando…" : `Carregar mais (${formatNumber(changes.length)} de ${formatNumber(Number(total))})`}
          </Button>
        )}

        {allowDecision && (
          <div className="flex flex-col-reverse gap-3 border-t pt-5 sm:flex-row sm:justify-end">
            <Button
              variant="outline"
              disabled={reviewMutation.isPending}
              onClick={() => decide("decline")}
            >
              <XCircle /> Não, manter a versão atual
            </Button>
            <Button
              disabled={reviewMutation.isPending}
              onClick={() => decide("approve")}
            >
              {reviewMutation.isPending ? <LoaderCircle className="animate-spin" /> : <CheckCircle2 />}
              Sim, substituir pela nova versão
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  )
}

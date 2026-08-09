import { useInfiniteQuery, useQuery } from "@tanstack/react-query"
import { createColumnHelper, tableFeatures, useTable } from "@tanstack/react-table"
import { useVirtualizer } from "@tanstack/react-virtual"
import {
  ArrowDownToLine,
  CircleAlert,
  Eraser,
  FileSearch,
  Filter,
  Hash,
  Layers3,
  ListFilter,
  LoaderCircle,
  MapPin,
  Search,
  SlidersHorizontal,
} from "lucide-react"
import { useEffect, useMemo, useRef, useState } from "react"
import { useSearchParams } from "react-router-dom"
import { toast } from "sonner"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Separator } from "@/components/ui/separator"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet"
import { Skeleton } from "@/components/ui/skeleton"
import { useAuth } from "@/contexts/auth-context"
import { exportLedger, fetchImports, fetchLedger } from "@/lib/api"
import { formatCurrency, formatDate, formatNumber, formatPeriod } from "@/lib/format"
import { cn } from "@/lib/utils"
import type { ImportRecord, LedgerEntry, LedgerFilterState } from "@/types/api"

const features = tableFeatures({})
const columnHelper = createColumnHelper<typeof features, LedgerEntry>()
const EMPTY_ROWS: LedgerEntry[] = []
const COLUMN_WIDTHS: Record<string, number> = {
  posting_date: 104,
  account_code: 230,
  result_center_code: 132,
  journal_entry_code: 120,
  history_raw: 390,
  debit: 132,
  credit: 132,
  running_balance: 132,
  origin: 76,
}

const emptyFilters = (importId = ""): LedgerFilterState => ({
  import_id: importId,
  date_from: "",
  date_to: "",
  account_code: "",
  reduced_code: "",
  result_center: "",
  batch_code: "",
  journal_entry_code: "",
  nature: "",
  amount_min: "",
  amount_max: "",
  history: "",
})

function filterCount(filters: LedgerFilterState) {
  return Object.entries(filters).filter(([key, value]) => key !== "import_id" && value).length
}

function normalizeAmountInput(value: string) {
  const compact = value.trim().replaceAll(" ", "")
  return compact.includes(",")
    ? compact.replaceAll(".", "").replace(",", ".")
    : compact
}

export function LedgerPage() {
  const { session } = useAuth()
  const token = session!.access_token
  const [searchParams, setSearchParams] = useSearchParams()
  const initialImport = searchParams.get("import_id") ?? ""
  const [draft, setDraft] = useState<LedgerFilterState>(() => emptyFilters(initialImport))
  const [applied, setApplied] = useState<LedgerFilterState>(() => emptyFilters(initialImport))
  const [selectedRow, setSelectedRow] = useState<LedgerEntry | null>(null)
  const [filtersOpen, setFiltersOpen] = useState(true)
  const scrollRef = useRef<HTMLDivElement>(null)

  const importsQuery = useQuery({
    queryKey: ["imports"],
    queryFn: () => fetchImports(token),
    staleTime: 20_000,
  })
  const readyImports = (importsQuery.data ?? []).filter((item) => item.status === "ready")

  const ledgerQuery = useInfiniteQuery({
    queryKey: ["ledger", applied],
    queryFn: ({ pageParam }) => fetchLedger(token, applied, pageParam),
    initialPageParam: null as number | null,
    getNextPageParam: (lastPage) => lastPage.next_cursor ?? undefined,
    enabled: readyImports.length > 0,
  })
  const rows = ledgerQuery.data?.pages.flatMap((page) => page.items) ?? EMPTY_ROWS
  const total = ledgerQuery.data?.pages[0]?.total ?? null

  const columns = useMemo(
    () =>
      columnHelper.columns([
        columnHelper.accessor("posting_date", {
          header: "Data",
          cell: (info) => <span className="font-medium tabular-nums">{formatDate(info.getValue())}</span>,
        }),
        columnHelper.accessor("account_code", {
          header: "Conta",
          cell: (info) => (
            <div className="min-w-0">
              <p className="truncate font-medium">{info.row.original.account_code}</p>
              <p className="mt-1 truncate text-[11px] text-muted-foreground">
                {info.row.original.reduced_code} · {info.row.original.account_description}
              </p>
            </div>
          ),
        }),
        columnHelper.accessor("result_center_code", {
          header: "C. resultado",
          cell: (info) => <span className="font-mono text-[11px]">{info.getValue()}</span>,
        }),
        columnHelper.accessor("journal_entry_code", {
          header: "Lote / Lanç.",
          cell: (info) => (
            <div className="text-xs tabular-nums">
              <p>{info.row.original.batch_code}</p>
              <p className="mt-1 text-muted-foreground">{info.getValue()}</p>
            </div>
          ),
        }),
        columnHelper.accessor("history_raw", {
          header: "Histórico",
          cell: (info) => <p className="line-clamp-2 pr-4 text-xs leading-5">{info.getValue()}</p>,
        }),
        columnHelper.accessor("debit", {
          header: "Débito",
          cell: (info) => (
            <span className={cn("font-medium tabular-nums", Number(info.getValue()) === 0 && "text-muted-foreground/50")}>
              {formatCurrency(info.getValue())}
            </span>
          ),
        }),
        columnHelper.accessor("credit", {
          header: "Crédito",
          cell: (info) => (
            <span className={cn("font-medium tabular-nums", Number(info.getValue()) === 0 && "text-muted-foreground/50")}>
              {formatCurrency(info.getValue())}
            </span>
          ),
        }),
        columnHelper.accessor("running_balance", {
          header: "Saldo",
          cell: (info) => (
            <span className="font-medium tabular-nums">
              {formatCurrency(info.getValue())} <small className="text-muted-foreground">{info.row.original.balance_side}</small>
            </span>
          ),
        }),
        columnHelper.display({
          id: "origin",
          header: "Origem",
          cell: (info) => (
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={`Ver origem da linha ${info.row.original.source_row}`}
              onClick={() => setSelectedRow(info.row.original)}
            >
              <FileSearch />
            </Button>
          ),
        }),
      ]),
    [],
  )
  const table = useTable({ features, columns, data: rows })
  const tableRows = table.getRowModel().rows
  const virtualizer = useVirtualizer({
    count: tableRows.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => 61,
    overscan: 10,
  })
  const virtualRows = virtualizer.getVirtualItems()

  useEffect(() => {
    const last = virtualRows.at(-1)
    if (
      last &&
      last.index >= tableRows.length - 8 &&
      ledgerQuery.hasNextPage &&
      !ledgerQuery.isFetchingNextPage
    ) {
      void ledgerQuery.fetchNextPage()
    }
  }, [virtualRows, tableRows.length, ledgerQuery])

  function applyFilters() {
    setApplied({
      ...draft,
      amount_min: normalizeAmountInput(draft.amount_min),
      amount_max: normalizeAmountInput(draft.amount_max),
    })
    const next = new URLSearchParams()
    if (draft.import_id) next.set("import_id", draft.import_id)
    setSearchParams(next, { replace: true })
    scrollRef.current?.scrollTo({ top: 0 })
  }

  function clearFilters() {
    const cleared = emptyFilters(draft.import_id)
    setDraft(cleared)
    setApplied(cleared)
  }

  const selectedImport: ImportRecord | undefined = readyImports.find(
    (item) => String(item.id) === (applied.import_id || String(readyImports.find((entry) => entry.is_active)?.id ?? "")),
  )
  const tableWidth = Object.values(COLUMN_WIDTHS).reduce((sum, width) => sum + width, 0)

  return (
    <div className="mx-auto w-full max-w-[1600px] px-4 py-7 sm:px-7 lg:px-10 lg:py-9">
      <header className="mb-7 flex flex-col justify-between gap-4 xl:flex-row xl:items-end">
        <div>
          <div className="mb-2 flex items-center gap-2 text-xs font-semibold tracking-[.14em] text-primary uppercase">
            <Search className="size-3.5" /> Exploração do Razão
          </div>
          <h1 className="text-3xl font-semibold tracking-[-.035em] sm:text-4xl">Consulta de lançamentos</h1>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">
            Pesquise uma versão por dimensões contábeis e abra a linha exata do arquivo de origem.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" onClick={() => setFiltersOpen((current) => !current)}>
            <SlidersHorizontal /> {filtersOpen ? "Ocultar filtros" : "Mostrar filtros"}
            {filterCount(applied) > 0 && <Badge className="ml-1 h-5 min-w-5 px-1 text-[10px]">{filterCount(applied)}</Badge>}
          </Button>
          <Button
            onClick={() => {
              toast.promise(exportLedger(token, applied), {
                loading: "Preparando CSV filtrado…",
                success: "Exportação iniciada",
                error: (cause) => (cause instanceof Error ? cause.message : "Falha na exportação"),
              })
            }}
            disabled={rows.length === 0}
          >
            <ArrowDownToLine /> Exportar CSV
          </Button>
        </div>
      </header>

      {filtersOpen && (
        <Card className="mb-5 border-border/80 shadow-sm">
          <CardHeader className="border-b bg-muted/20 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <CardTitle className="flex items-center gap-2 text-base"><ListFilter className="size-4 text-primary" /> Filtros</CardTitle>
              <CardDescription className="mt-1">Os mesmos critérios serão usados na exportação.</CardDescription>
            </div>
            <Button variant="ghost" size="sm" onClick={clearFilters}><Eraser /> Limpar campos</Button>
          </CardHeader>
          <CardContent className="p-5">
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-6">
              <div className="space-y-2 sm:col-span-2">
                <Label>Versão</Label>
                <Select
                  value={draft.import_id || "active"}
                  onValueChange={(value) => setDraft((current) => ({ ...current, import_id: value === "active" ? "" : String(value) }))}
                >
                  <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="active">Versão ativa</SelectItem>
                    {readyImports.map((item) => (
                      <SelectItem key={item.id} value={String(item.id)}>
                        v{item.version_number} · {item.company_name} · {formatPeriod(item.period_start, item.period_end)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <FilterInput label="Data inicial" type="date" value={draft.date_from} onChange={(value) => setDraft((current) => ({ ...current, date_from: value }))} />
              <FilterInput label="Data final" type="date" value={draft.date_to} onChange={(value) => setDraft((current) => ({ ...current, date_to: value }))} />
              <FilterInput label="Conta" placeholder="1.1.1…" value={draft.account_code} onChange={(value) => setDraft((current) => ({ ...current, account_code: value }))} />
              <FilterInput label="Conta reduzida" placeholder="Ex.: 125" value={draft.reduced_code} onChange={(value) => setDraft((current) => ({ ...current, reduced_code: value }))} />
              <FilterInput label="Centro de resultado" placeholder="00.00.00.00" value={draft.result_center} onChange={(value) => setDraft((current) => ({ ...current, result_center: value }))} />
              <FilterInput label="Lote" placeholder="Ex.: 300" value={draft.batch_code} onChange={(value) => setDraft((current) => ({ ...current, batch_code: value }))} />
              <FilterInput label="Lançamento" placeholder="Ex.: 944" value={draft.journal_entry_code} onChange={(value) => setDraft((current) => ({ ...current, journal_entry_code: value }))} />
              <div className="space-y-2">
                <Label>Natureza</Label>
                <Select
                  value={draft.nature || "all"}
                  onValueChange={(value) => setDraft((current) => ({ ...current, nature: value === "all" ? "" : (value as "debit" | "credit") }))}
                >
                  <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Débitos e créditos</SelectItem>
                    <SelectItem value="debit">Somente débitos</SelectItem>
                    <SelectItem value="credit">Somente créditos</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <FilterInput label="Valor mínimo" inputMode="decimal" placeholder="0,00" value={draft.amount_min} onChange={(value) => setDraft((current) => ({ ...current, amount_min: value }))} />
              <FilterInput label="Valor máximo" inputMode="decimal" placeholder="100.000,00" value={draft.amount_max} onChange={(value) => setDraft((current) => ({ ...current, amount_max: value }))} />
              <div className="space-y-2 sm:col-span-2 xl:col-span-3">
                <Label htmlFor="history">Histórico contém</Label>
                <div className="relative">
                  <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
                  <Input id="history" className="pl-9" placeholder="Fornecedor, documento, descrição…" value={draft.history} onChange={(event) => setDraft((current) => ({ ...current, history: event.target.value }))} />
                </div>
              </div>
              <div className="flex items-end sm:col-span-2 xl:col-span-1">
                <Button className="w-full" onClick={applyFilters}><Filter /> Aplicar filtros</Button>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      <Card className="overflow-hidden border-border/80 shadow-sm">
        <CardHeader className="border-b bg-muted/20 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <CardTitle className="truncate text-base">
              {selectedImport ? `v${selectedImport.version_number} · ${selectedImport.company_name}` : "Lançamentos da versão ativa"}
            </CardTitle>
            <CardDescription className="mt-1">
              {selectedImport ? formatPeriod(selectedImport.period_start, selectedImport.period_end) : "Selecione uma versão para consultar"}
            </CardDescription>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-2 sm:mt-0">
            <Badge variant="outline">{formatNumber(rows.length)} carregados</Badge>
            {total !== null && <Badge variant="secondary">{formatNumber(total)} encontrados</Badge>}
          </div>
        </CardHeader>
        <CardContent className="p-0">
          {importsQuery.isLoading || ledgerQuery.isLoading ? (
            <div className="space-y-2 p-5">
              <Skeleton className="h-10 w-full" />
              {[1, 2, 3, 4, 5, 6].map((item) => <Skeleton key={item} className="h-14 w-full" />)}
            </div>
          ) : readyImports.length === 0 ? (
            <EmptyLedger icon={Layers3} title="Nenhuma versão pronta" description="Conclua uma importação válida antes de consultar o Razão." />
          ) : ledgerQuery.isError ? (
            <EmptyLedger icon={CircleAlert} title="A consulta falhou" description={ledgerQuery.error.message} destructive />
          ) : rows.length === 0 ? (
            <EmptyLedger icon={FileSearch} title="Nenhum lançamento encontrado" description="Ajuste ou limpe os filtros para ampliar a busca." />
          ) : (
            <div ref={scrollRef} className="relative max-h-[calc(100svh-255px)] min-h-[520px] overflow-auto">
              <table className="grid text-left text-xs" style={{ width: `${tableWidth}px` }}>
                <thead className="sticky top-0 z-10 grid border-b bg-background/96 shadow-xs backdrop-blur">
                  {table.getHeaderGroups().map((group) => (
                    <tr key={group.id} className="flex w-full">
                      {group.headers.map((header) => (
                        <th
                          key={header.id}
                          className="flex h-11 items-center border-r px-3 text-[10px] font-semibold tracking-[.08em] text-muted-foreground uppercase last:border-r-0"
                          style={{ width: `${COLUMN_WIDTHS[header.column.id] ?? 120}px` }}
                        >
                          {header.isPlaceholder ? null : <table.FlexRender header={header} />}
                        </th>
                      ))}
                    </tr>
                  ))}
                </thead>
                <tbody
                  className="relative grid"
                  style={{ height: `${virtualizer.getTotalSize()}px` }}
                >
                  {virtualRows.map((virtualRow) => {
                    const row = tableRows[virtualRow.index]
                    return (
                      <tr
                        key={row.id}
                        ref={virtualizer.measureElement}
                        data-index={virtualRow.index}
                        className="absolute flex w-full border-b bg-background transition-colors hover:bg-muted/35"
                        style={{ transform: `translateY(${virtualRow.start}px)` }}
                      >
                        {row.getAllCells().map((cell) => (
                          <td
                            key={cell.id}
                            className="flex min-h-15 items-center overflow-hidden border-r px-3 py-2 last:border-r-0"
                            style={{ width: `${COLUMN_WIDTHS[cell.column.id] ?? 120}px` }}
                          >
                            <table.FlexRender cell={cell} />
                          </td>
                        ))}
                      </tr>
                    )
                  })}
                </tbody>
              </table>
              {ledgerQuery.isFetchingNextPage && (
                <div className="sticky bottom-3 mx-auto flex w-fit items-center gap-2 rounded-full border bg-background/95 px-3 py-1.5 text-xs shadow-lg">
                  <LoaderCircle className="size-3.5 animate-spin" /> Carregando mais lançamentos…
                </div>
              )}
            </div>
          )}
        </CardContent>
      </Card>

      <Sheet open={selectedRow !== null} onOpenChange={(open) => !open && setSelectedRow(null)}>
        <SheetContent className="w-full sm:max-w-md">
          {selectedRow && (
            <>
              <SheetHeader className="border-b p-5 pr-12">
                <Badge variant="outline" className="mb-3 w-fit"><MapPin className="size-3" /> Origem preservada</Badge>
                <SheetTitle className="text-xl">Linha {formatNumber(selectedRow.source_ordinal)}</SheetTitle>
                <SheetDescription className="mt-1">{selectedRow.file_name}</SheetDescription>
              </SheetHeader>
              <div className="space-y-6 overflow-y-auto p-5">
                <div className="rounded-2xl bg-[#07111f] p-5 text-white">
                  <p className="text-xs text-slate-400">{formatDate(selectedRow.posting_date)}</p>
                  <p className="mt-2 text-base font-semibold">{selectedRow.account_code}</p>
                  <p className="mt-1 text-xs leading-5 text-slate-300">{selectedRow.account_description}</p>
                  <div className="mt-4 grid grid-cols-2 gap-3">
                    <div className="rounded-xl bg-white/6 p-3">
                      <p className="text-[10px] text-slate-400">Débito</p>
                      <p className="mt-1 text-sm font-semibold">{formatCurrency(selectedRow.debit)}</p>
                    </div>
                    <div className="rounded-xl bg-white/6 p-3">
                      <p className="text-[10px] text-slate-400">Crédito</p>
                      <p className="mt-1 text-sm font-semibold">{formatCurrency(selectedRow.credit)}</p>
                    </div>
                  </div>
                </div>
                <div>
                  <h3 className="text-xs font-semibold tracking-[.12em] text-muted-foreground uppercase">Localização física</h3>
                  <div className="mt-3 divide-y rounded-xl border">
                    {[
                      [FileSearch, "Arquivo", selectedRow.file_name],
                      [Layers3, "Aba", `${selectedRow.sheet_index + 1} · ${selectedRow.sheet_name}`],
                      [Hash, "Linha", formatNumber(selectedRow.source_row)],
                    ].map(([Icon, label, value]) => {
                      const RowIcon = Icon as typeof FileSearch
                      return (
                        <div key={String(label)} className="flex items-start gap-3 px-4 py-3">
                          <RowIcon className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                          <div className="min-w-0">
                            <p className="text-[10px] text-muted-foreground">{String(label)}</p>
                            <p className="mt-1 break-all text-xs font-medium">{String(value)}</p>
                          </div>
                        </div>
                      )
                    })}
                  </div>
                </div>
                <div>
                  <h3 className="text-xs font-semibold tracking-[.12em] text-muted-foreground uppercase">Lançamento</h3>
                  <div className="mt-3 rounded-xl border p-4 text-xs leading-5">
                    <div className="grid grid-cols-2 gap-3">
                      <p><span className="text-muted-foreground">Lote</span><br /><strong>{selectedRow.batch_code}</strong></p>
                      <p><span className="text-muted-foreground">Lançamento</span><br /><strong>{selectedRow.journal_entry_code}</strong></p>
                      <p><span className="text-muted-foreground">Centro</span><br /><strong>{selectedRow.result_center_code}</strong></p>
                      <p><span className="text-muted-foreground">Conta reduzida</span><br /><strong>{selectedRow.reduced_code}</strong></p>
                    </div>
                    <Separator className="my-4" />
                    <p className="text-muted-foreground">Histórico original</p>
                    <p className="mt-2 leading-6">{selectedRow.history_raw}</p>
                  </div>
                </div>
              </div>
            </>
          )}
        </SheetContent>
      </Sheet>
    </div>
  )
}

function FilterInput({
  label,
  value,
  onChange,
  ...props
}: {
  label: string
  value: string
  onChange: (value: string) => void
} & Omit<React.ComponentProps<typeof Input>, "value" | "onChange">) {
  const id = `filter-${label.toLowerCase().replaceAll(" ", "-")}`
  return (
    <div className="space-y-2">
      <Label htmlFor={id}>{label}</Label>
      <Input id={id} value={value} onChange={(event) => onChange(event.target.value)} {...props} />
    </div>
  )
}

function EmptyLedger({
  icon: Icon,
  title,
  description,
  destructive = false,
}: {
  icon: typeof FileSearch
  title: string
  description: string
  destructive?: boolean
}) {
  return (
    <div className="grid min-h-[520px] place-items-center p-8 text-center">
      <div className="max-w-sm">
        <div className={cn("mx-auto grid size-12 place-items-center rounded-2xl border bg-background", destructive ? "text-destructive" : "text-muted-foreground")}>
          <Icon className="size-5" />
        </div>
        <p className="mt-4 font-medium">{title}</p>
        <p className="mt-1.5 text-sm leading-6 text-muted-foreground">{description}</p>
      </div>
    </div>
  )
}

import {
  Ban,
  CheckCircle2,
  CircleAlert,
  Clock3,
  GitCompareArrows,
  LoaderCircle,
  ShieldCheck,
  XCircle,
} from "lucide-react"

import { Badge } from "@/components/ui/badge"
import { cn } from "@/lib/utils"
import type { ImportStatus } from "@/types/api"

const statusConfig: Record<
  ImportStatus,
  { label: string; icon: typeof CheckCircle2; className: string; spin?: boolean }
> = {
  queued: { label: "Na fila", icon: Clock3, className: "border-slate-200 bg-slate-50 text-slate-700" },
  parsing: {
    label: "Lendo arquivo",
    icon: LoaderCircle,
    className: "border-sky-200 bg-sky-50 text-sky-700 dark:bg-sky-950/40 dark:text-sky-300",
    spin: true,
  },
  validating: {
    label: "Validando",
    icon: ShieldCheck,
    className: "border-indigo-200 bg-indigo-50 text-indigo-700 dark:bg-indigo-950/40 dark:text-indigo-300",
  },
  uploading: {
    label: "Enviando",
    icon: LoaderCircle,
    className: "border-cyan-200 bg-cyan-50 text-cyan-700 dark:bg-cyan-950/40 dark:text-cyan-300",
    spin: true,
  },
  loading: {
    label: "Gravando",
    icon: LoaderCircle,
    className: "border-violet-200 bg-violet-50 text-violet-700 dark:bg-violet-950/40 dark:text-violet-300",
    spin: true,
  },
  awaiting_review: {
    label: "Aguardando decisão",
    icon: GitCompareArrows,
    className: "border-amber-300 bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300",
  },
  ready: {
    label: "Pronta",
    icon: CheckCircle2,
    className: "border-emerald-200 bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300",
  },
  declined: {
    label: "Recusada",
    icon: Ban,
    className: "border-slate-300 bg-slate-100 text-slate-700 dark:bg-slate-900 dark:text-slate-300",
  },
  rejected: {
    label: "Rejeitada",
    icon: CircleAlert,
    className: "border-amber-200 bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300",
  },
  failed: {
    label: "Falhou",
    icon: XCircle,
    className: "border-rose-200 bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300",
  },
}

export function StatusBadge({ status, className }: { status: ImportStatus; className?: string }) {
  const config = statusConfig[status]
  const Icon = config.icon
  return (
    <Badge variant="outline" className={cn("gap-1.5 font-medium", config.className, className)}>
      <Icon className={cn("size-3.5", config.spin && "animate-spin")} aria-hidden="true" />
      {config.label}
    </Badge>
  )
}

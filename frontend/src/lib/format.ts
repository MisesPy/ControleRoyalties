export const formatCurrency = (value: string | number | null | undefined) =>
  new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
    minimumFractionDigits: 2,
  }).format(Number(value ?? 0))

export const formatNumber = (value: number | null | undefined) =>
  new Intl.NumberFormat("pt-BR").format(value ?? 0)

export const formatDate = (value: string | null | undefined) => {
  if (!value) return "—"
  const normalized = value.length === 10 ? `${value}T12:00:00` : value
  return new Intl.DateTimeFormat("pt-BR").format(new Date(normalized))
}

export const formatDateTime = (value: string | null | undefined) => {
  if (!value) return "—"
  return new Intl.DateTimeFormat("pt-BR", {
    dateStyle: "short",
    timeStyle: "short",
  }).format(new Date(value))
}

export const formatBytes = (value: number) => {
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} KB`
  return `${(value / 1024 / 1024).toFixed(1)} MB`
}

export const formatPeriod = (start?: string | null, end?: string | null) =>
  start && end ? `${formatDate(start)} — ${formatDate(end)}` : "Período não identificado"

export const shortHash = (value: string) => `${value.slice(0, 7)}…${value.slice(-5)}`

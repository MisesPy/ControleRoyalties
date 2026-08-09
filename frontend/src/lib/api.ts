import type {
  CursorPage,
  ImportChangePage,
  ImportChangeType,
  ImportDetails,
  ImportJob,
  ImportRecord,
  LedgerEntry,
  LedgerFilterState,
} from "@/types/api"

export class ApiError extends Error {
  status: number

  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

export async function apiFetch<T>(
  token: string,
  path: string,
  init: RequestInit = {},
): Promise<T> {
  const headers = new Headers(init.headers)
  headers.set("Authorization", `Bearer ${token}`)
  if (init.body && !(init.body instanceof FormData)) {
    headers.set("Content-Type", "application/json")
  }
  const response = await fetch(path, { ...init, headers })
  if (!response.ok) {
    let message = `A solicitação falhou (${response.status}).`
    try {
      const payload = (await response.json()) as { detail?: string | Array<{ msg?: string }> }
      if (typeof payload.detail === "string") {
        message = payload.detail
      } else if (Array.isArray(payload.detail)) {
        const validationMessages = payload.detail
          .map((issue) => issue.msg)
          .filter((value): value is string => Boolean(value))
        if (validationMessages.length) message = validationMessages.join(" ")
      }
    } catch {
      // Mantém a mensagem segura e genérica.
    }
    throw new ApiError(response.status, message)
  }
  return response.json() as Promise<T>
}

export const fetchImports = (token: string) =>
  apiFetch<ImportRecord[]>(token, "/api/imports")

export const fetchImportDetails = (token: string, importId: number) =>
  apiFetch<ImportDetails>(token, `/api/imports/${importId}`)

export const activateImport = (token: string, importId: number) =>
  apiFetch<ImportRecord>(token, `/api/imports/${importId}/activate`, { method: "POST" })

export const fetchImportChanges = (
  token: string,
  importId: number,
  changeType: ImportChangeType | "all",
  cursor: number | null,
) => {
  const params = new URLSearchParams({ limit: "200" })
  if (changeType !== "all") params.set("change_type", changeType)
  if (cursor !== null) params.set("cursor", String(cursor))
  return apiFetch<ImportChangePage>(token, `/api/imports/${importId}/changes?${params.toString()}`)
}

export const reviewImport = (
  token: string,
  importId: number,
  decision: "approve" | "decline",
) =>
  apiFetch<ImportRecord>(token, `/api/imports/${importId}/review`, {
    method: "POST",
    body: JSON.stringify({ decision }),
  })

export const uploadImport = async (token: string, file: File) => {
  const body = new FormData()
  body.append("file", file)
  return apiFetch<ImportJob>(token, "/api/imports", { method: "POST", body })
}

export async function streamImportJob(
  token: string,
  jobId: string,
  onEvent: (job: ImportJob) => void,
  signal: AbortSignal,
) {
  const response = await fetch(`/api/import-jobs/${jobId}/events`, {
    headers: { Authorization: `Bearer ${token}` },
    signal,
  })
  if (!response.ok || !response.body) {
    throw new ApiError(response.status, "Não foi possível acompanhar o progresso da importação.")
  }
  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ""
  while (true) {
    const { value, done } = await reader.read()
    if (done) break
    buffer += decoder.decode(value, { stream: true })
    const frames = buffer.split("\n\n")
    buffer = frames.pop() ?? ""
    for (const frame of frames) {
      const data = frame
        .split("\n")
        .filter((line) => line.startsWith("data:"))
        .map((line) => line.slice(5).trim())
        .join("\n")
      if (data) onEvent(JSON.parse(data) as ImportJob)
    }
  }
}

export const filtersToSearchParams = (filters: LedgerFilterState) => {
  const params = new URLSearchParams()
  for (const [key, value] of Object.entries(filters)) {
    if (value) params.set(key, value)
  }
  return params
}

export async function fetchLedger(
  token: string,
  filters: LedgerFilterState,
  cursor: number | null,
) {
  const params = filtersToSearchParams(filters)
  params.set("limit", "300")
  if (cursor) params.set("cursor", String(cursor))
  return apiFetch<CursorPage<LedgerEntry>>(token, `/api/ledger?${params.toString()}`)
}

export async function exportLedger(token: string, filters: LedgerFilterState) {
  const params = filtersToSearchParams(filters)
  const response = await fetch(`/api/ledger/export.csv?${params.toString()}`, {
    headers: { Authorization: `Bearer ${token}` },
  })
  if (!response.ok) {
    throw new ApiError(response.status, "Não foi possível exportar o Razão filtrado.")
  }
  const blob = await response.blob()
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement("a")
  anchor.href = url
  anchor.download = "razao_filtrado.csv"
  document.body.append(anchor)
  anchor.click()
  anchor.remove()
  URL.revokeObjectURL(url)
}

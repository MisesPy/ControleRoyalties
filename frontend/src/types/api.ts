export type ImportStatus =
  | "queued"
  | "parsing"
  | "validating"
  | "uploading"
  | "loading"
  | "awaiting_review"
  | "ready"
  | "declined"
  | "rejected"
  | "failed"

export type ValidationIssue = {
  severity: "error" | "warning"
  code: string
  message: string
  sheet_name?: string | null
  source_row?: number | null
  field_name?: string | null
}

export type ImportSummary = {
  filename: string
  schema_profile?: string | null
  company_name?: string | null
  cnpj?: string | null
  period_start?: string | null
  period_end?: string | null
  physical_rows: number
  sheet_count: number
  account_count: number
  transaction_count: number
  result_center_count: number
  debit_total: string
  credit_total: string
  debit_credit_delta: string
  elapsed_seconds: number
}

export type ImportJob = {
  job_id: string
  status: ImportStatus
  stage: string
  progress: number
  message: string
  sequence: number
  filename: string
  file_size_bytes: number
  file_sha256: string
  import_id: number | null
  existing_import: boolean
  summary: ImportSummary | null
  issues: ValidationIssue[]
  details: Record<string, unknown>
  created_at: string
  updated_at: string
}

export type ImportComparison = {
  comparison_version?: number
  has_previous?: boolean
  previous_import_id?: number
  requires_review?: boolean
  review_stale?: boolean
  overlap_start?: string
  overlap_end?: string
  baseline_overlap_count?: number
  candidate_overlap_count?: number
  unchanged_count?: number
  derived_only_count?: number
  modified_count?: number
  added_count?: number
  removed_count?: number
  change_count?: number
  core_match_count?: number
  content_match_count?: number
  content_changed_estimate?: number
  added_rows?: number
  removed_rows?: number
}

export type ImportRecord = {
  id: number
  company_id: number
  company_name: string
  cnpj: string
  version_number: number
  status: ImportStatus
  file_name: string
  file_sha256: string
  file_size_bytes: number
  storage_object_path: string | null
  period_start: string
  period_end: string
  physical_row_count: number
  sheet_count: number
  account_count: number
  transaction_count: number
  result_center_count: number
  debit_total: number | string
  credit_total: number | string
  debit_credit_delta: number | string
  is_active: boolean
  review_decision: "approve" | "decline" | null
  reviewed_at: string | null
  reviewed_by: string | null
  comparison: ImportComparison
  failure_message: string | null
  created_at: string
  completed_at: string | null
}

export type ImportChangeType = "modified" | "added" | "removed"

export type LedgerChangeSnapshot = {
  entry_id: number
  source_ordinal: number
  posting_date: string
  account_code: string
  reduced_code: string
  account_description: string
  result_center_code: string
  batch_code: string
  journal_entry_code: string
  history_raw: string
  debit: string | number
  credit: string | number
  running_balance: string | number
  balance_side: "D" | "C"
  file_name: string
  sheet_index: number
  sheet_name: string
  source_row: number
}

export type ImportChangeItem = {
  id: number
  import_id: number
  baseline_import_id: number | null
  change_ordinal: number
  change_type: ImportChangeType
  match_method: "exact_core" | "unique_locator" | "unmatched"
  changed_fields: string[]
  effective_date: string
  account_code: string
  journal_entry_code: string
  before_data: LedgerChangeSnapshot | null
  after_data: LedgerChangeSnapshot | null
}

export type ImportChangePage = {
  items: ImportChangeItem[]
  next_cursor: number | null
  total: number | null
}

export type ImportDetails = {
  import: ImportRecord
  sheets: Array<{
    id: number
    sheet_index: number
    sheet_name: string
    physical_row_count: number
    transaction_count: number
    header_row_count: number
    account_header_row_count: number
  }>
  accounts: Array<Record<string, unknown>>
  issues: ValidationIssue[]
}

export type LedgerEntry = {
  id: number
  import_id: number
  version_number: number
  is_active: boolean
  file_name: string
  source_ordinal: number
  sheet_index: number
  sheet_name: string
  source_row: number
  posting_date: string
  account_code: string
  reduced_code: string
  account_description: string
  result_center_code: string
  batch_code: string
  journal_entry_code: string
  history_raw: string
  debit: string | number
  credit: string | number
  running_balance: string | number
  balance_side: "D" | "C"
}

export type CursorPage<T> = {
  items: T[]
  next_cursor: number | null
  total: number | null
}

export type LedgerFilterState = {
  import_id: string
  date_from: string
  date_to: string
  account_code: string
  reduced_code: string
  result_center: string
  batch_code: string
  journal_entry_code: string
  nature: "" | "debit" | "credit"
  amount_min: string
  amount_max: string
  history: string
}

export type PublicConfig = {
  supabaseUrl: string
  supabasePublishableKey: string
  maxUploadMb: number
  environment: string
}

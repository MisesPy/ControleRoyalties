from __future__ import annotations

from datetime import date, datetime
from decimal import Decimal
from enum import StrEnum
from typing import Any, Literal

from pydantic import BaseModel, Field, model_validator


class ImportStatus(StrEnum):
    QUEUED = "queued"
    PARSING = "parsing"
    VALIDATING = "validating"
    UPLOADING = "uploading"
    LOADING = "loading"
    AWAITING_REVIEW = "awaiting_review"
    READY = "ready"
    DECLINED = "declined"
    REJECTED = "rejected"
    FAILED = "failed"


class ValidationIssue(BaseModel):
    severity: Literal["error", "warning"]
    code: str
    message: str
    sheet_name: str | None = None
    source_row: int | None = None
    field_name: str | None = None


class ImportSummary(BaseModel):
    filename: str
    company_name: str | None = None
    cnpj: str | None = None
    period_start: date | None = None
    period_end: date | None = None
    physical_rows: int = 0
    sheet_count: int = 0
    account_count: int = 0
    transaction_count: int = 0
    result_center_count: int = 0
    debit_total: Decimal = Decimal("0.00")
    credit_total: Decimal = Decimal("0.00")
    debit_credit_delta: Decimal = Decimal("0.00")
    elapsed_seconds: float = 0


class ImportJobResponse(BaseModel):
    job_id: str
    status: ImportStatus
    stage: str
    progress: float
    message: str
    sequence: int
    filename: str
    file_size_bytes: int
    file_sha256: str
    import_id: int | None = None
    existing_import: bool = False
    summary: dict[str, Any] | None = None
    issues: list[dict[str, Any]] = Field(default_factory=list)
    details: dict[str, Any] = Field(default_factory=dict)
    created_at: datetime
    updated_at: datetime


class LedgerFilters(BaseModel):
    import_id: int | None = None
    date_from: date | None = None
    date_to: date | None = None
    account_code: str | None = None
    reduced_code: str | None = None
    result_center: str | None = None
    batch_code: str | None = None
    journal_entry_code: str | None = None
    nature: Literal["debit", "credit"] | None = None
    amount_min: Decimal | None = None
    amount_max: Decimal | None = None
    history: str | None = None
    cursor: int | None = None
    limit: int = Field(default=200, ge=1, le=500)

    @model_validator(mode="after")
    def validate_ranges(self) -> LedgerFilters:
        if self.date_from and self.date_to and self.date_from > self.date_to:
            raise ValueError("A data inicial não pode ser posterior à data final.")
        if self.amount_min is not None and self.amount_min < 0:
            raise ValueError("O valor mínimo não pode ser negativo.")
        if self.amount_max is not None and self.amount_max < 0:
            raise ValueError("O valor máximo não pode ser negativo.")
        if (
            self.amount_min is not None
            and self.amount_max is not None
            and self.amount_min > self.amount_max
        ):
            raise ValueError("O valor mínimo não pode ser maior que o valor máximo.")
        return self


class LedgerEntry(BaseModel):
    id: int
    import_id: int
    version_number: int
    source_ordinal: int
    posting_date: date
    account_code: str
    reduced_code: str
    account_description: str
    result_center_code: str
    batch_code: str
    journal_entry_code: str
    history_raw: str
    debit: Decimal
    credit: Decimal
    running_balance: Decimal
    balance_side: Literal["D", "C"]
    sheet_index: int
    sheet_name: str
    source_row: int
    file_name: str


class CursorPage(BaseModel):
    items: list[dict[str, Any]]
    next_cursor: int | None
    total: int | None = None


class ReviewDecisionRequest(BaseModel):
    decision: Literal["approve", "decline"]


class LedgerChangeSnapshot(BaseModel):
    entry_id: int
    source_ordinal: int
    posting_date: date
    account_code: str
    reduced_code: str
    account_description: str
    result_center_code: str
    batch_code: str
    journal_entry_code: str
    history_raw: str
    debit: Decimal
    credit: Decimal
    running_balance: Decimal
    balance_side: Literal["D", "C"]
    file_name: str
    sheet_index: int
    sheet_name: str
    source_row: int


class ImportChangeItem(BaseModel):
    id: int
    import_id: int
    baseline_import_id: int | None
    change_ordinal: int
    change_type: Literal["modified", "added", "removed"]
    match_method: Literal["exact_core", "unique_locator", "unmatched"]
    changed_fields: list[str]
    effective_date: date
    account_code: str
    journal_entry_code: str
    before_data: LedgerChangeSnapshot | None
    after_data: LedgerChangeSnapshot | None


class ImportChangePage(BaseModel):
    items: list[ImportChangeItem]
    next_cursor: int | None
    total: int | None = None

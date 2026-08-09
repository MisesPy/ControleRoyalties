from __future__ import annotations

from dataclasses import asdict, dataclass, field
from datetime import date
from decimal import Decimal
from enum import StrEnum
from typing import Any


class IssueSeverity(StrEnum):
    ERROR = "error"
    WARNING = "warning"


@dataclass(slots=True)
class ValidationIssue:
    severity: IssueSeverity
    code: str
    message: str
    sheet_name: str | None = None
    source_row: int | None = None
    field_name: str | None = None

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


@dataclass(slots=True)
class SheetSummary:
    sheet_index: int
    sheet_name: str
    physical_rows: int
    transaction_rows: int = 0
    header_rows: int = 0
    account_header_rows: int = 0
    blank_rows: int = 0

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


@dataclass(slots=True)
class AccountSnapshot:
    account_code: str
    description: str
    reduced_code: str
    opening_balance: Decimal
    opening_side: str
    total_debit: Decimal = Decimal("0.00")
    total_credit: Decimal = Decimal("0.00")
    closing_balance: Decimal = Decimal("0.00")
    closing_side: str = "D"
    transaction_count: int = 0
    first_sheet_name: str = ""
    first_source_row: int = 0

    def to_dict(self) -> dict[str, Any]:
        data = asdict(self)
        for key in (
            "opening_balance",
            "total_debit",
            "total_credit",
            "closing_balance",
        ):
            data[key] = format(data[key], "f")
        return data


@dataclass(slots=True)
class LedgerEntry:
    source_ordinal: int
    sheet_index: int
    sheet_name: str
    source_row: int
    account_code: str
    posting_date: date
    batch_code: str
    journal_entry_code: str
    history_raw: str
    history_normalized: str
    result_center_code: str
    debit: Decimal
    credit: Decimal
    running_balance: Decimal
    balance_side: str
    core_fingerprint: str
    review_fingerprint: str
    content_fingerprint: str

    def to_dict(self) -> dict[str, Any]:
        data = asdict(self)
        data["posting_date"] = self.posting_date.isoformat()
        for key in ("debit", "credit", "running_balance"):
            data[key] = format(data[key], "f")
        return data


@dataclass(slots=True)
class ParseSummary:
    filename: str
    schema_profile: str | None = None
    company_name: str | None = None
    cnpj: str | None = None
    period_start: date | None = None
    period_end: date | None = None
    physical_rows: int = 0
    transaction_count: int = 0
    account_count: int = 0
    result_center_count: int = 0
    debit_total: Decimal = Decimal("0.00")
    credit_total: Decimal = Decimal("0.00")
    debit_credit_delta: Decimal = Decimal("0.00")
    report_header_count: int = 0
    column_header_count: int = 0
    account_header_count: int = 0
    total_row_count: int = 0
    blank_row_count: int = 0
    elapsed_seconds: float = 0.0

    def to_dict(self) -> dict[str, Any]:
        data = asdict(self)
        for key in ("period_start", "period_end"):
            value = data[key]
            data[key] = value.isoformat() if value else None
        for key in ("debit_total", "credit_total", "debit_credit_delta"):
            data[key] = format(data[key], "f")
        return data


@dataclass(slots=True)
class ParseResult:
    summary: ParseSummary
    sheets: list[SheetSummary] = field(default_factory=list)
    accounts: list[AccountSnapshot] = field(default_factory=list)
    entries: list[LedgerEntry] = field(default_factory=list)
    issues: list[ValidationIssue] = field(default_factory=list)

    @property
    def is_valid(self) -> bool:
        return not any(issue.severity == IssueSeverity.ERROR for issue in self.issues)

    def to_preview_dict(self) -> dict[str, Any]:
        return {
            "is_valid": self.is_valid,
            "summary": self.summary.to_dict(),
            "sheets": [sheet.to_dict() for sheet in self.sheets],
            "issues": [issue.to_dict() for issue in self.issues],
        }

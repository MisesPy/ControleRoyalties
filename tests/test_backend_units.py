from __future__ import annotations

from datetime import date
from decimal import Decimal
from pathlib import Path
from uuid import uuid4

import pytest
from app import api as api_module
from app.api import (
    TERMINAL_STAGES,
    _csv_text,
    _ledger_params,
    _temp_upload_path,
    get_import_changes,
    review_import,
)
from app.auth import AuthenticatedUser
from app.importer import (
    ImportBlockingValidationError,
    _assert_account_dimension_compatibility,
    _insert_idempotent_child_rows,
    _is_existing_storage_object_error,
    _remote_import_summary,
    _storage_file_too_large_message,
)
from app.jobs import ImportJob, JobManager
from app.parser.models import AccountSnapshot, ParseResult, ParseSummary
from app.schemas import LedgerFilters, ReviewDecisionRequest
from app.supabase_client import SupabaseRequestError
from fastapi import HTTPException
from pydantic import ValidationError
from tusclient.exceptions import TusUploadFailed


def test_ledger_filters_build_safe_postgrest_contract() -> None:
    filters = LedgerFilters(
        import_id=7,
        date_from=date(2026, 4, 1),
        date_to=date(2026, 6, 30),
        account_code="1.1.1.01.0001",
        history="Pagamento Café",
        amount_min="10.00",
        amount_max="100.00",
    )
    params = _ledger_params(filters, import_id=7, limit=200, cursor=300)
    assert params["import_id"] == "eq.7"
    assert params["source_ordinal"] == "gt.300"
    assert params["and"] == "(posting_date.gte.2026-04-01,posting_date.lte.2026-06-30)"
    assert params["account_code"] == "eq.1.1.1.01.0001"
    assert params["history_normalized"] == "ilike.*PAGAMENTO CAFE*"
    assert params["or"] == "(and(debit.gte.10.00,debit.lte.100.00),and(credit.gte.10.00,credit.lte.100.00))"


def test_job_snapshot_never_exposes_token_or_local_path() -> None:
    manager = JobManager()
    job = manager.add(
        ImportJob(
            user_id=uuid4(),
            access_token="secret-session-token",
            filename="razao.xls",
            file_size_bytes=123,
            file_sha256="a" * 64,
            temp_path=Path(__file__),
        )
    )
    snapshot = manager.snapshot(job.id, job.user_id)
    assert snapshot is not None
    assert "access_token" not in snapshot
    assert "temp_path" not in snapshot
    assert snapshot["filename"] == "razao.xls"
    assert manager.snapshot(job.id, uuid4()) is None


def test_review_states_end_the_sse_stream() -> None:
    assert {"awaiting_review", "declined"} <= TERMINAL_STAGES


@pytest.mark.parametrize("filename", ["razao.xls", "razao.xlsx"])
def test_temp_upload_path_preserves_workbook_extension(filename: str) -> None:
    temp_dir = Path("temp-imports")
    path = _temp_upload_path(temp_dir, uuid4(), filename)
    assert path.suffix == Path(filename).suffix
    assert path.parent == temp_dir


def test_amount_range_respects_selected_nature() -> None:
    filters = LedgerFilters(nature="debit", amount_min=Decimal("10"), amount_max=Decimal("20"))
    params = _ledger_params(filters, import_id=8, limit=100, cursor=None)
    assert "or" not in params
    assert params["and"] == "(debit.gt.0,debit.gte.10,debit.lte.20)"


def test_storage_size_error_explains_free_plan_limit() -> None:
    message = _storage_file_too_large_message(52_678_151)
    assert "HTTP 413" in message
    assert "50 MB" in message
    assert "Nenhum lançamento foi gravado" in message


def test_remote_import_summary_uses_frontend_contract_names() -> None:
    summary = _remote_import_summary(
        {
            "file_name": "razao.xls",
            "physical_row_count": 120,
            "transaction_count": 40,
            "debit_total": "10.00",
            "credit_total": "10.00",
            "debit_credit_delta": "0.00",
        }
    )
    assert summary["filename"] == "razao.xls"
    assert summary["physical_rows"] == 120
    assert summary["transaction_count"] == 40


@pytest.mark.parametrize(
    "payload",
    [
        {"date_from": date(2026, 5, 1), "date_to": date(2026, 4, 1)},
        {"amount_min": Decimal("20"), "amount_max": Decimal("10")},
        {"amount_min": Decimal("-0.01")},
    ],
)
def test_ledger_filters_reject_invalid_ranges(payload: dict[str, object]) -> None:
    with pytest.raises(ValidationError):
        LedgerFilters(**payload)


def test_csv_text_neutralizes_excel_formulas() -> None:
    assert _csv_text("=HYPERLINK(\"https://example.invalid\")") == "'=HYPERLINK(\"https://example.invalid\")"
    assert _csv_text("Histórico normal") == "Histórico normal"


@pytest.mark.asyncio
async def test_import_changes_endpoint_preserves_filter_and_cursor_contract(monkeypatch) -> None:
    class FakeClient:
        async def select(self, resource: str, *, params: dict[str, str], count: bool):
            assert resource == "import_entry_changes"
            assert count is True
            assert params["import_id"] == "eq.42"
            assert params["change_type"] == "eq.modified"
            assert params["change_ordinal"] == "gt.100"
            assert params["order"] == "change_ordinal.asc"
            assert params["limit"] == "1"
            return (
                [
                    {
                        "id": 7,
                        "import_id": 42,
                        "baseline_import_id": 41,
                        "change_ordinal": 101,
                        "change_type": "modified",
                        "match_method": "exact_core",
                        "changed_fields": ["history"],
                        "effective_date": "2026-01-10",
                        "account_code": "1.1.1",
                        "journal_entry_code": "100",
                        "before_data": {
                            "entry_id": 1,
                            "source_ordinal": 1,
                            "posting_date": "2026-01-10",
                            "account_code": "1.1.1",
                            "reduced_code": "10",
                            "account_description": "Caixa",
                            "result_center_code": "01",
                            "batch_code": "10",
                            "journal_entry_code": "100",
                            "history_raw": "Antes",
                            "debit": "10.00",
                            "credit": "0.00",
                            "running_balance": "10.00",
                            "balance_side": "D",
                            "file_name": "antes.xls",
                            "sheet_index": 0,
                            "sheet_name": "Page 1",
                            "source_row": 10,
                        },
                        "after_data": {
                            "entry_id": 2,
                            "source_ordinal": 1,
                            "posting_date": "2026-01-10",
                            "account_code": "1.1.1",
                            "reduced_code": "10",
                            "account_description": "Caixa",
                            "result_center_code": "01",
                            "batch_code": "10",
                            "journal_entry_code": "100",
                            "history_raw": "Depois",
                            "debit": "10.00",
                            "credit": "0.00",
                            "running_balance": "10.00",
                            "balance_side": "D",
                            "file_name": "depois.xls",
                            "sheet_index": 0,
                            "sheet_name": "Page 1",
                            "source_row": 10,
                        },
                    }
                ],
                250,
            )

    monkeypatch.setattr(api_module, "_client", lambda _request, _user: FakeClient())
    user = AuthenticatedUser(uuid4(), "owner@example.com", "token")
    page = await get_import_changes(
        import_id=42,
        request=object(),  # type: ignore[arg-type]
        user=user,
        change_type="modified",
        cursor=100,
        limit=1,
    )
    assert page.next_cursor == 101
    assert page.total == 250
    assert page.items[0].changed_fields == ["history"]


@pytest.mark.asyncio
async def test_stale_review_is_persisted_but_requires_a_second_confirmation(monkeypatch) -> None:
    class FakeClient:
        async def rpc(self, function_name: str, arguments: dict[str, object]):
            assert function_name == "resolve_import_review"
            assert arguments == {"p_import_id": 42, "p_decision": "approve"}
            return {
                "id": 42,
                "status": "awaiting_review",
                "comparison": {"review_stale": True, "change_count": 3},
            }

    monkeypatch.setattr(api_module, "_client", lambda _request, _user: FakeClient())
    user = AuthenticatedUser(uuid4(), "owner@example.com", "token")
    with pytest.raises(HTTPException) as caught:
        await review_import(
            import_id=42,
            payload=ReviewDecisionRequest(decision="approve"),
            request=object(),  # type: ignore[arg-type]
            user=user,
        )
    assert caught.value.status_code == 409
    assert "recalculadas" in str(caught.value.detail)


def test_existing_tus_object_is_safe_to_reuse_only_for_explicit_conflict() -> None:
    existing = TusUploadFailed("upload failed", 409, '{"code":"AssetAlreadyExists"}')
    generic = TusUploadFailed("upload failed", 409, '{"code":"ResourceLocked"}')
    assert _is_existing_storage_object_error(existing)
    assert not _is_existing_storage_object_error(generic)


@pytest.mark.asyncio
async def test_child_insert_falls_back_per_row_after_duplicate_batch() -> None:
    class FakeClient:
        def __init__(self) -> None:
            self.calls: list[object] = []

        async def insert(self, _resource: str, rows: object, **_kwargs: object) -> list[dict[str, object]]:
            self.calls.append(rows)
            if isinstance(rows, list):
                raise SupabaseRequestError(409, "duplicate key")
            if rows == {"source_ordinal": 1}:
                raise SupabaseRequestError(409, "duplicate key")
            return []

    client = FakeClient()
    await _insert_idempotent_child_rows(
        client,  # type: ignore[arg-type]
        "ledger_entries",
        [{"source_ordinal": 1}, {"source_ordinal": 2}],
    )
    assert client.calls == [
        [{"source_ordinal": 1}, {"source_ordinal": 2}],
        {"source_ordinal": 1},
        {"source_ordinal": 2},
    ]


@pytest.mark.asyncio
async def test_account_dimension_conflict_blocks_a_new_version() -> None:
    class FakeClient:
        async def select(self, _resource: str, *, params: dict[str, str]):
            assert params["company_id"] == "eq.9"
            return (
                [
                    {
                        "account_code": "1.1.1",
                        "reduced_code": "10",
                        "description_normalized": "CAIXA",
                    }
                ],
                None,
            )

    parsed = ParseResult(
        summary=ParseSummary(filename="razao.xls"),
        accounts=[
            AccountSnapshot(
                account_code="1.1.1",
                description="Banco",
                reduced_code="10",
                opening_balance=Decimal("0"),
                opening_side="D",
            )
        ],
    )
    with pytest.raises(ImportBlockingValidationError, match="1.1.1"):
        await _assert_account_dimension_compatibility(FakeClient(), 9, parsed)  # type: ignore[arg-type]

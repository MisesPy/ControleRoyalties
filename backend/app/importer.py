from __future__ import annotations

import asyncio
import re
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import httpx
from tusclient.exceptions import TusCommunicationError

from .config import Settings
from .jobs import ImportJob, JobManager
from .parser.models import ParseResult
from .parser.razao import normalize_history, parse_razao
from .schemas import ImportStatus
from .supabase_client import (
    SupabaseDataClient,
    SupabaseRequestError,
    chunked,
    upload_file_tus,
)


class ImportBlockingValidationError(RuntimeError):
    def __init__(self, code: str, message: str):
        super().__init__(message)
        self.code = code


class StorageFileTooLargeError(RuntimeError):
    """The Storage plan rejected the original before any ledger rows were sent."""


def _storage_file_too_large_message(file_size_bytes: int) -> str:
    size_mib = file_size_bytes / (1024 * 1024)
    return (
        f"O Supabase recusou o original de {size_mib:.1f} MiB (HTTP 413). "
        "O limite global de arquivos do Storage é menor que este arquivo. "
        "No plano Free, o máximo é 50 MB; aumente o plano/limite do Storage "
        "ou use um arquivo menor. Nenhum lançamento foi gravado."
    )


async def _insert_idempotent_child_rows(
    client: SupabaseDataClient,
    resource: str,
    rows: list[dict[str, Any]],
) -> None:
    """Insert child rows without an ON CONFLICT read-policy requirement.

    Child tables intentionally hide non-ready imports from SELECT. PostgREST's
    ``resolution=ignore-duplicates`` uses an ``ON CONFLICT`` path that also
    evaluates SELECT RLS, so it fails for those transient rows. A plain batch
    insert keeps the visibility boundary intact; only a duplicate-key retry is
    expanded to individual inserts, where existing rows are safely ignored.
    """
    if not rows:
        return
    try:
        await client.insert(resource, rows)
        return
    except SupabaseRequestError as exc:
        if exc.status_code != 409:
            raise

    for row in rows:
        try:
            await client.insert(resource, row)
        except SupabaseRequestError as exc:
            if exc.status_code != 409:
                raise


def _storage_filename(filename: str) -> str:
    base = Path(filename).name
    safe = re.sub(r"[^A-Za-z0-9._-]+", "_", base).strip("._")
    return (safe or "razao.xls")[-140:]


def _content_type(filename: str) -> str:
    if filename.lower().endswith(".xlsx"):
        return "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    return "application/vnd.ms-excel"


def _is_existing_storage_object_error(exc: TusCommunicationError) -> bool:
    response_text = str(exc.response_content or "").casefold()
    return exc.status_code in {400, 409} and (
        "already exists" in response_text
        or "already_exists" in response_text
        or "assetalreadyexists" in response_text
    )


def _parser_progress(manager: JobManager, job_id: str):
    def callback(stage: str, percent: float, message: str, details: dict[str, Any] | None) -> None:
        status = ImportStatus.VALIDATING if stage == "validating" else ImportStatus.PARSING
        manager.update(
            job_id,
            status=status,
            stage=stage,
            progress=min(percent, 72),
            message=message,
            details=details or {},
        )

    return callback


async def _find_import_by_hash(client: SupabaseDataClient, file_sha256: str) -> dict[str, Any] | None:
    rows, _ = await client.select(
        "import_history",
        params={
            "select": "*",
            "file_sha256": f"eq.{file_sha256}",
            "limit": "1",
        },
    )
    return rows[0] if rows else None


def _remote_import_summary(record: dict[str, Any]) -> dict[str, Any]:
    return {
        "filename": record.get("file_name"),
        "schema_profile": record.get("schema_profile"),
        "company_name": record.get("company_name"),
        "cnpj": record.get("cnpj"),
        "period_start": record.get("period_start"),
        "period_end": record.get("period_end"),
        "physical_rows": record.get("physical_row_count", 0),
        "sheet_count": record.get("sheet_count", 0),
        "account_count": record.get("account_count", 0),
        "transaction_count": record.get("transaction_count", 0),
        "result_center_count": record.get("result_center_count", 0),
        "debit_total": record.get("debit_total", "0.00"),
        "credit_total": record.get("credit_total", "0.00"),
        "debit_credit_delta": record.get("debit_credit_delta", "0.00"),
        "elapsed_seconds": 0,
    }


async def _upsert_company(
    client: SupabaseDataClient,
    owner_id: str,
    cnpj: str,
    company_name: str,
) -> dict[str, Any]:
    rows = await client.insert(
        "companies",
        {
            "owner_id": owner_id,
            "cnpj": cnpj,
            "name": company_name,
        },
        on_conflict="owner_id,cnpj",
        merge_duplicates=True,
        returning=True,
    )
    if not rows:
        raise RuntimeError("A empresa não pôde ser criada ou localizada.")
    return rows[0]


async def _next_version(
    client: SupabaseDataClient,
    company_id: int,
    period_start: str,
    period_end: str,
) -> int:
    rows, _ = await client.select(
        "imports",
        params={
            "select": "version_number",
            "company_id": f"eq.{company_id}",
            "period_start": f"eq.{period_start}",
            "period_end": f"eq.{period_end}",
            "order": "version_number.desc",
            "limit": "1",
        },
    )
    return int(rows[0]["version_number"]) + 1 if rows else 1


async def _assert_account_dimension_compatibility(
    client: SupabaseDataClient,
    company_id: int,
    parsed: ParseResult,
) -> None:
    existing: dict[str, dict[str, Any]] = {}
    offset = 0
    while True:
        rows, _ = await client.select(
            "accounts",
            params={
                "select": "account_code,reduced_code,description_normalized",
                "company_id": f"eq.{company_id}",
                "order": "id.asc",
                "limit": "1000",
                "offset": str(offset),
            },
        )
        for row in rows:
            existing[str(row["account_code"])] = row
        if len(rows) < 1000:
            break
        offset += len(rows)

    conflicts: list[str] = []
    for account in parsed.accounts:
        previous = existing.get(account.account_code)
        if previous is None:
            continue
        if (
            str(previous["reduced_code"]) != account.reduced_code
            or str(previous["description_normalized"]) != normalize_history(account.description)
        ):
            conflicts.append(account.account_code)

    if conflicts:
        preview = ", ".join(conflicts[:5])
        suffix = "" if len(conflicts) <= 5 else f" e mais {len(conflicts) - 5}"
        raise ImportBlockingValidationError(
            "account_dimension_conflict",
            "Descrição ou conta reduzida diverge de versão anterior para "
            f"{len(conflicts)} conta(s): {preview}{suffix}.",
        )


async def _create_import(
    client: SupabaseDataClient,
    job: ImportJob,
    owner_id: str,
    company_id: int,
    parsed: ParseResult,
) -> dict[str, Any]:
    summary = parsed.summary
    if not summary.period_start or not summary.period_end or not summary.schema_profile:
        raise RuntimeError("O resultado validado não contém período ou perfil de layout.")
    version = await _next_version(
        client,
        company_id,
        summary.period_start.isoformat(),
        summary.period_end.isoformat(),
    )
    payload = {
        "owner_id": owner_id,
        "company_id": company_id,
        "version_number": version,
        "status": "uploading",
        "file_name": job.filename,
        "file_sha256": job.file_sha256,
        "file_size_bytes": job.file_size_bytes,
        "schema_profile": summary.schema_profile,
        "period_start": summary.period_start.isoformat(),
        "period_end": summary.period_end.isoformat(),
        "physical_row_count": summary.physical_rows,
        "sheet_count": len(parsed.sheets),
        "account_count": summary.account_count,
        "transaction_count": summary.transaction_count,
        "result_center_count": summary.result_center_count,
        "debit_total": format(summary.debit_total, "f"),
        "credit_total": format(summary.credit_total, "f"),
        "debit_credit_delta": format(summary.debit_credit_delta, "f"),
        "started_at": datetime.now(UTC).isoformat(),
    }
    for _ in range(3):
        try:
            rows = await client.insert("imports", payload, returning=True)
            if rows:
                return rows[0]
        except SupabaseRequestError as exc:
            if exc.status_code != 409:
                raise
            duplicate = await _find_import_by_hash(client, job.file_sha256)
            if duplicate:
                return duplicate
            version += 1
            payload["version_number"] = version
    raise RuntimeError("Não foi possível reservar a versão da importação.")


async def _upsert_accounts_and_centers(
    client: SupabaseDataClient,
    owner_id: str,
    company_id: int,
    parsed: ParseResult,
) -> tuple[dict[str, int], dict[str, int]]:
    account_rows = [
        {
            "owner_id": owner_id,
            "company_id": company_id,
            "account_code": account.account_code,
            "reduced_code": account.reduced_code,
            "description": account.description,
            "description_normalized": normalize_history(account.description),
        }
        for account in parsed.accounts
    ]
    account_result: list[dict[str, Any]] = []
    for batch in chunked(account_rows, 500):
        account_result.extend(
            await client.insert(
                "accounts",
                batch,
                on_conflict="owner_id,company_id,account_code",
                merge_duplicates=True,
                returning=True,
            )
        )
    account_ids = {str(row["account_code"]): int(row["id"]) for row in account_result}

    center_codes = sorted({entry.result_center_code for entry in parsed.entries})
    center_rows = [
        {
            "owner_id": owner_id,
            "company_id": company_id,
            "center_code": code,
        }
        for code in center_codes
    ]
    center_result = await client.insert(
        "result_centers",
        center_rows,
        on_conflict="owner_id,company_id,center_code",
        merge_duplicates=True,
        returning=True,
    )
    center_ids = {str(row["center_code"]): int(row["id"]) for row in center_result}

    if len(account_ids) != len(account_rows) or len(center_ids) != len(center_rows):
        raise RuntimeError("O mapeamento de contas ou centros de resultado ficou incompleto.")
    return account_ids, center_ids


async def _persist_parsed_result(
    settings: Settings,
    http: httpx.AsyncClient,
    manager: JobManager,
    job: ImportJob,
    parsed: ParseResult,
    existing: dict[str, Any] | None = None,
) -> dict[str, Any]:
    owner_id = str(job.user_id)
    client = SupabaseDataClient(settings, http, job.access_token)
    summary = parsed.summary
    if not summary.cnpj or not summary.company_name:
        raise RuntimeError("Empresa ou CNPJ ausente após a validação.")

    manager.update(
        job.id,
        status=ImportStatus.UPLOADING,
        stage="preparing_cloud",
        progress=73,
        message="Preparando a versão segura no Supabase",
    )
    company = await _upsert_company(client, owner_id, summary.cnpj, summary.company_name)
    company_id = int(company["id"])
    await _assert_account_dimension_compatibility(client, company_id, parsed)
    remote_import = existing or await _create_import(client, job, owner_id, company_id, parsed)
    import_id = int(remote_import["id"])
    job.import_id = import_id
    manager.update(job.id, import_id=import_id)

    if remote_import.get("status") in {"ready", "awaiting_review", "declined"}:
        return remote_import

    await client.update(
        "imports",
        {"status": "uploading", "failure_message": None},
        params={"id": f"eq.{import_id}"},
    )

    storage_path = remote_import.get("storage_object_path")
    if not storage_path:
        storage_path = f"{owner_id}/{company_id}/{import_id}/{job.file_sha256}-{_storage_filename(job.filename)}"

        def storage_progress(uploaded: int, total: int) -> None:
            manager.update(
                job.id,
                stage="uploading_source",
                progress=74 + (uploaded / max(total, 1)) * 8,
                message=f"Enviando arquivo original: {uploaded / 1024 / 1024:.1f} de {total / 1024 / 1024:.1f} MB",
                details={"uploaded_bytes": uploaded, "total_bytes": total},
            )

        try:
            await asyncio.to_thread(
                upload_file_tus,
                settings,
                job.access_token,
                job.temp_path,
                storage_path,
                _content_type(job.filename),
                storage_progress,
            )
        except TusCommunicationError as exc:
            if exc.status_code == 413:
                raise StorageFileTooLargeError(_storage_file_too_large_message(job.file_size_bytes)) from exc
            if not _is_existing_storage_object_error(exc):
                raise
            manager.update(
                job.id,
                stage="uploading_source",
                progress=82,
                message="O arquivo original já estava armazenado; retomando a carga.",
            )
        await client.update(
            "imports",
            {"storage_object_path": storage_path, "status": "loading"},
            params={"id": f"eq.{import_id}"},
        )
    else:
        await client.update("imports", {"status": "loading"}, params={"id": f"eq.{import_id}"})

    manager.update(
        job.id,
        status=ImportStatus.LOADING,
        stage="loading_dimensions",
        progress=82,
        message="Gravando abas, contas e centros de resultado",
    )
    sheet_rows = [
        {
            "owner_id": owner_id,
            "import_id": import_id,
            "sheet_index": sheet.sheet_index,
            "sheet_name": sheet.sheet_name,
            "physical_row_count": sheet.physical_rows,
            "transaction_count": sheet.transaction_rows,
            "header_row_count": sheet.header_rows,
            "account_header_row_count": sheet.account_header_rows,
            "blank_row_count": sheet.blank_rows,
        }
        for sheet in parsed.sheets
    ]
    await _insert_idempotent_child_rows(client, "import_sheets", sheet_rows)
    account_ids, center_ids = await _upsert_accounts_and_centers(client, owner_id, company_id, parsed)

    import_account_rows = [
        {
            "owner_id": owner_id,
            "import_id": import_id,
            "account_id": account_ids[account.account_code],
            "opening_balance": format(account.opening_balance, "f"),
            "opening_side": account.opening_side,
            "total_debit": format(account.total_debit, "f"),
            "total_credit": format(account.total_credit, "f"),
            "closing_balance": format(account.closing_balance, "f"),
            "closing_side": account.closing_side,
            "transaction_count": account.transaction_count,
            "first_sheet_name": account.first_sheet_name,
            "first_source_row": account.first_source_row,
        }
        for account in parsed.accounts
    ]
    for batch in chunked(import_account_rows, settings.app_import_batch_size):
        await _insert_idempotent_child_rows(client, "import_accounts", batch)

    total_batches = max(
        (len(parsed.entries) + settings.app_import_batch_size - 1) // settings.app_import_batch_size,
        1,
    )
    for batch_index, entries in enumerate(
        chunked(
            [
                {
                    "owner_id": owner_id,
                    "import_id": import_id,
                    "account_id": account_ids[entry.account_code],
                    "result_center_id": center_ids[entry.result_center_code],
                    "source_ordinal": entry.source_ordinal,
                    "sheet_index": entry.sheet_index,
                    "sheet_name": entry.sheet_name,
                    "source_row": entry.source_row,
                    "posting_date": entry.posting_date.isoformat(),
                    "batch_code": entry.batch_code,
                    "journal_entry_code": entry.journal_entry_code,
                    "history_raw": entry.history_raw,
                    "history_normalized": entry.history_normalized,
                    "debit": format(entry.debit, "f"),
                    "credit": format(entry.credit, "f"),
                    "running_balance": format(entry.running_balance, "f"),
                    "balance_side": entry.balance_side,
                    "core_fingerprint": entry.core_fingerprint,
                    "review_fingerprint": entry.review_fingerprint,
                    "content_fingerprint": entry.content_fingerprint,
                }
                for entry in parsed.entries
            ],
            settings.app_import_batch_size,
        )
    ):
        await _insert_idempotent_child_rows(client, "ledger_entries", entries)
        completed = batch_index + 1
        manager.update(
            job.id,
            stage="loading_entries",
            progress=84 + (completed / total_batches) * 12,
            message=f"Gravando lançamentos: lote {completed} de {total_batches}",
            details={"completed_batches": completed, "total_batches": total_batches},
        )

    warnings = [issue.to_dict() for issue in parsed.issues if str(issue.severity) == "warning"]
    if warnings:
        await client.insert(
            "import_issues",
            [
                {
                    "owner_id": owner_id,
                    "import_id": import_id,
                    "severity": issue["severity"],
                    "issue_code": issue["code"],
                    "message": issue["message"],
                    "sheet_name": issue.get("sheet_name"),
                    "source_row": issue.get("source_row"),
                    "field_name": issue.get("field_name"),
                }
                for issue in warnings
            ],
        )

    manager.update(
        job.id,
        stage="finalizing",
        progress=97,
        message="Reconciliando contagens e totais diretamente no banco",
    )
    finalized = await client.rpc(
        "finalize_import",
        {
            "p_import_id": import_id,
            "p_expected_entries": summary.transaction_count,
            "p_expected_debit": format(summary.debit_total, "f"),
            "p_expected_credit": format(summary.credit_total, "f"),
        },
    )
    if isinstance(finalized, list):
        return finalized[0]
    return finalized


async def process_import_job(
    settings: Settings,
    http: httpx.AsyncClient,
    manager: JobManager,
    job_id: str,
) -> None:
    job = manager.get(job_id)
    if job is None:
        return
    client = SupabaseDataClient(settings, http, job.access_token)
    remote_import: dict[str, Any] | None = None
    try:
        manager.update(
            job.id,
            status=ImportStatus.PARSING,
            stage="checking_duplicate",
            progress=1,
            message="Verificando se este arquivo já foi importado",
        )
        remote_import = await _find_import_by_hash(client, job.file_sha256)
        if remote_import and remote_import.get("status") == "ready":
            manager.update(
                job.id,
                status=ImportStatus.READY,
                stage="reused",
                progress=100,
                message="Este arquivo já estava importado; a versão existente foi reutilizada.",
                import_id=int(remote_import["id"]),
                existing_import=True,
                summary=_remote_import_summary(remote_import),
            )
            return
        if remote_import and remote_import.get("status") in {"awaiting_review", "declined"}:
            remote_status = ImportStatus(str(remote_import["status"]))
            awaiting = remote_status == ImportStatus.AWAITING_REVIEW
            manager.update(
                job.id,
                status=remote_status,
                stage="awaiting_review" if awaiting else "declined",
                progress=100,
                message=(
                    "Este arquivo já está aguardando sua decisão sobre alterações retroativas."
                    if awaiting
                    else "Este arquivo já foi recusado e permanece preservado para auditoria."
                ),
                import_id=int(remote_import["id"]),
                existing_import=True,
                summary=_remote_import_summary(remote_import),
                details={"comparison": remote_import.get("comparison", {})},
            )
            return

        parsed = await asyncio.to_thread(
            parse_razao,
            job.temp_path,
            _parser_progress(manager, job.id),
        )
        preview = parsed.to_preview_dict()
        preview["summary"]["sheet_count"] = len(parsed.sheets)
        manager.update(
            job.id,
            summary=preview["summary"],
            issues=preview["issues"],
        )
        if not parsed.is_valid:
            manager.update(
                job.id,
                status=ImportStatus.REJECTED,
                stage="rejected",
                progress=100,
                message="Arquivo rejeitado. Nenhum dado contábil foi enviado ao Supabase.",
                details={"error_count": sum(i["severity"] == "error" for i in preview["issues"])},
            )
            return

        finalized = await _persist_parsed_result(
            settings,
            http,
            manager,
            job,
            parsed,
            remote_import,
        )
        finalized_status = ImportStatus(str(finalized["status"]))
        awaiting_review = finalized_status == ImportStatus.AWAITING_REVIEW
        manager.update(
            job.id,
            status=finalized_status,
            stage="awaiting_review" if awaiting_review else "ready",
            progress=100,
            message=(
                "Alterações retroativas foram encontradas. Revise as diferenças antes de substituir a versão atual."
                if awaiting_review
                else "Importação concluída e versão ativada com sucesso."
            ),
            import_id=int(finalized["id"]),
            existing_import=remote_import is not None,
            details={"comparison": finalized.get("comparison", {})},
        )
    except ImportBlockingValidationError as exc:
        manager.update(
            job.id,
            status=ImportStatus.REJECTED,
            stage="rejected",
            progress=100,
            message="Arquivo rejeitado por conflito com uma dimensão já cadastrada.",
            issues=[
                *job.issues,
                {
                    "severity": "error",
                    "code": exc.code,
                    "message": str(exc),
                    "sheet_name": None,
                    "source_row": None,
                    "field_name": "account_code",
                },
            ],
        )
    except Exception as exc:
        if job.import_id is not None:
            try:
                await client.update(
                    "imports",
                    {"status": "failed", "failure_message": str(exc)[:1000]},
                    params={"id": f"eq.{job.import_id}"},
                )
            except Exception:
                pass
        if isinstance(exc, StorageFileTooLargeError):
            message = str(exc)
        elif isinstance(exc, SupabaseRequestError):
            message = f"Falha ao comunicar com o Supabase: {exc}"
        else:
            message = f"A importação não pôde ser concluída: {exc}"
        manager.update(
            job.id,
            status=ImportStatus.FAILED,
            stage="failed",
            progress=100,
            message=message,
            details={"error_type": type(exc).__name__},
        )
    finally:
        try:
            job.temp_path.unlink(missing_ok=True)
        except OSError:
            pass

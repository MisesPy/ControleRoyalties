from __future__ import annotations

import asyncio
import csv
import hashlib
import io
import json
from collections.abc import AsyncIterator
from datetime import date, datetime
from pathlib import Path
from typing import Annotated, Any
from uuid import UUID, uuid4

import httpx
from fastapi import (
    APIRouter,
    Depends,
    File,
    HTTPException,
    Query,
    Request,
    UploadFile,
    status,
)
from fastapi.encoders import jsonable_encoder
from fastapi.responses import StreamingResponse

from .auth import AuthenticatedUser, require_user
from .config import Settings, get_settings
from .importer import process_import_job
from .jobs import ImportJob, job_manager
from .parser.razao import normalize_history
from .schemas import (
    CursorPage,
    ImportChangePage,
    ImportJobResponse,
    LedgerFilters,
    ReviewDecisionRequest,
)
from .supabase_client import SupabaseDataClient, SupabaseRequestError

router = APIRouter(prefix="/api")
UserDependency = Annotated[AuthenticatedUser, Depends(require_user)]
TERMINAL_STAGES = {
    "awaiting_review",
    "ready",
    "declined",
    "rejected",
    "failed",
    "reused",
}


def _client(request: Request, user: AuthenticatedUser) -> SupabaseDataClient:
    return SupabaseDataClient(get_settings(), request.app.state.http, user.access_token)


def _temp_upload_path(temp_dir: Path, user_id: UUID, original_name: str) -> Path:
    suffix = Path(original_name).suffix.lower()
    return temp_dir / (
        f"{user_id}-{hashlib.sha256(original_name.encode()).hexdigest()[:10]}-{uuid4().hex}{suffix}"
    )


@router.get("/config")
async def public_config() -> dict[str, Any]:
    settings = get_settings()
    return {
        "supabaseUrl": settings.supabase_url,
        "supabasePublishableKey": settings.publishable_key,
        "maxUploadMb": settings.app_max_upload_mb,
        "environment": settings.app_environment,
    }


@router.get("/health")
async def health(request: Request) -> dict[str, Any]:
    settings = get_settings()
    supabase_status = "unreachable"
    latency_ms: int | None = None
    started = asyncio.get_running_loop().time()
    try:
        response = await request.app.state.http.request(
            "HEAD",
            f"{settings.supabase_url}/rest/v1/",
            headers={"apikey": settings.publishable_key},
            timeout=5,
        )
        latency_ms = round((asyncio.get_running_loop().time() - started) * 1000)
        supabase_status = "reachable" if response.status_code < 500 else "degraded"
    except httpx.HTTPError:
        pass
    return {
        "status": "ok" if supabase_status == "reachable" else "degraded",
        "backend": "ready",
        "supabase": supabase_status,
        "latencyMs": latency_ms,
        "timestamp": datetime.now().astimezone().isoformat(),
    }


@router.post("/imports", response_model=ImportJobResponse, status_code=status.HTTP_202_ACCEPTED)
async def create_import(
    request: Request,
    user: UserDependency,
    file: Annotated[UploadFile, File(description="Arquivo Razão em .xls ou .xlsx")],
) -> dict[str, Any]:
    settings: Settings = get_settings()
    original_name = Path(file.filename or "").name
    if Path(original_name).suffix.lower() not in {".xls", ".xlsx"}:
        raise HTTPException(status.HTTP_415_UNSUPPORTED_MEDIA_TYPE, "Envie um arquivo .xls ou .xlsx.")

    settings.temp_dir.mkdir(parents=True, exist_ok=True)
    temp_path = _temp_upload_path(settings.temp_dir, user.id, original_name)
    digest = hashlib.sha256()
    size = 0
    try:
        with temp_path.open("xb") as output:
            while chunk := await file.read(1024 * 1024):
                size += len(chunk)
                if size > settings.max_upload_bytes:
                    raise HTTPException(
                        status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
                        f"O arquivo ultrapassa o limite de {settings.app_max_upload_mb} MB.",
                    )
                digest.update(chunk)
                output.write(chunk)
    except Exception:
        temp_path.unlink(missing_ok=True)
        raise
    finally:
        await file.close()

    if size == 0:
        temp_path.unlink(missing_ok=True)
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "O arquivo enviado está vazio.")

    job = job_manager.add(
        ImportJob(
            user_id=user.id,
            access_token=user.access_token,
            filename=original_name,
            file_size_bytes=size,
            file_sha256=digest.hexdigest(),
            temp_path=temp_path,
        )
    )
    task = asyncio.create_task(
        process_import_job(settings, request.app.state.http, job_manager, job.id),
        name=f"import-{job.id}",
    )
    request.app.state.background_tasks.add(task)
    task.add_done_callback(request.app.state.background_tasks.discard)
    return job.public_dict()


@router.get("/import-jobs/{job_id}", response_model=ImportJobResponse)
async def get_import_job(job_id: str, user: UserDependency) -> dict[str, Any]:
    snapshot = job_manager.snapshot(job_id, user.id)
    if snapshot is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Trabalho de importação não encontrado.")
    return snapshot


@router.get("/import-jobs/{job_id}/events")
async def import_events(request: Request, job_id: str, user: UserDependency) -> StreamingResponse:
    if job_manager.get(job_id, user.id) is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Trabalho de importação não encontrado.")

    async def events() -> AsyncIterator[str]:
        last_sequence = -1
        keepalive = 0
        while not await request.is_disconnected():
            snapshot = job_manager.snapshot(job_id, user.id)
            if snapshot is None:
                break
            if snapshot["sequence"] != last_sequence:
                encoded = json.dumps(jsonable_encoder(snapshot), ensure_ascii=False)
                yield f"event: progress\ndata: {encoded}\n\n"
                last_sequence = snapshot["sequence"]
                if snapshot["stage"] in TERMINAL_STAGES:
                    break
            await asyncio.sleep(0.4)
            keepalive += 1
            if keepalive >= 35:
                yield ": keep-alive\n\n"
                keepalive = 0

    return StreamingResponse(
        events(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-store", "X-Accel-Buffering": "no"},
    )


@router.get("/imports")
async def list_imports(
    request: Request,
    user: UserDependency,
    limit: Annotated[int, Query(ge=1, le=200)] = 100,
) -> list[dict[str, Any]]:
    rows, _ = await _client(request, user).select(
        "import_history",
        params={"select": "*", "order": "created_at.desc,id.desc", "limit": str(limit)},
    )
    return rows


@router.get("/imports/{import_id}")
async def get_import(import_id: int, request: Request, user: UserDependency) -> dict[str, Any]:
    client = _client(request, user)
    imports, _ = await client.select("import_history", params={"select": "*", "id": f"eq.{import_id}", "limit": "1"})
    if not imports:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Importação não encontrada.")
    sheets, _ = await client.select(
        "import_sheets",
        params={
            "select": "*",
            "import_id": f"eq.{import_id}",
            "order": "sheet_index.asc",
        },
    )
    accounts, _ = await client.select(
        "import_accounts",
        params={
            "select": "*,accounts(account_code,reduced_code,description)",
            "import_id": f"eq.{import_id}",
        },
    )
    issues, _ = await client.select(
        "import_issues",
        params={"select": "*", "import_id": f"eq.{import_id}", "order": "id.asc"},
    )
    return {
        "import": imports[0],
        "sheets": sheets,
        "accounts": accounts,
        "issues": issues,
    }


@router.get("/imports/{import_id}/changes", response_model=ImportChangePage)
async def get_import_changes(
    import_id: int,
    request: Request,
    user: UserDependency,
    change_type: Annotated[str | None, Query(pattern="^(modified|added|removed)$")] = None,
    cursor: Annotated[int | None, Query(ge=0)] = None,
    limit: Annotated[int, Query(ge=1, le=500)] = 200,
) -> ImportChangePage:
    params: dict[str, Any] = {
        "select": (
            "id,import_id,baseline_import_id,change_ordinal,change_type,match_method,"
            "changed_fields,effective_date,account_code,journal_entry_code,before_data,after_data"
        ),
        "import_id": f"eq.{import_id}",
        "order": "change_ordinal.asc",
        "limit": str(limit),
    }
    if change_type:
        params["change_type"] = f"eq.{change_type}"
    if cursor is not None:
        params["change_ordinal"] = f"gt.{cursor}"

    rows, total = await _client(request, user).select(
        "import_entry_changes",
        params=params,
        count=True,
    )
    next_cursor = int(rows[-1]["change_ordinal"]) if len(rows) == limit else None
    return ImportChangePage(items=rows, next_cursor=next_cursor, total=total)


@router.post("/imports/{import_id}/review")
async def review_import(
    import_id: int,
    payload: ReviewDecisionRequest,
    request: Request,
    user: UserDependency,
) -> Any:
    try:
        result = await _client(request, user).rpc(
            "resolve_import_review",
            {"p_import_id": import_id, "p_decision": payload.decision},
        )
    except SupabaseRequestError as exc:
        message = str(exc)
        if "não encontrada" in message.casefold():
            raise HTTPException(status.HTTP_404_NOT_FOUND, "Importação não encontrada.") from exc
        if exc.status_code in {400, 409}:
            raise HTTPException(status.HTTP_409_CONFLICT, message) from exc
        raise

    record = result[0] if isinstance(result, list) else result
    if (
        payload.decision == "approve"
        and record.get("status") == "awaiting_review"
        and record.get("comparison", {}).get("review_stale")
    ):
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            "A versão de referência mudou. As diferenças foram recalculadas; revise-as novamente.",
        )
    return record


@router.post("/imports/{import_id}/activate")
async def activate_import(import_id: int, request: Request, user: UserDependency) -> Any:
    try:
        return await _client(request, user).rpc("activate_import", {"p_import_id": import_id})
    except SupabaseRequestError as exc:
        if exc.status_code in {400, 404}:
            raise HTTPException(status.HTTP_404_NOT_FOUND, str(exc)) from exc
        raise


async def _resolve_import_id(
    client: SupabaseDataClient,
    requested_import_id: int | None,
) -> int:
    if requested_import_id is not None:
        rows, _ = await client.select(
            "imports",
            params={
                "select": "id",
                "id": f"eq.{requested_import_id}",
                "status": "eq.ready",
                "limit": "1",
            },
        )
    else:
        rows, _ = await client.select(
            "imports",
            params={
                "select": "id",
                "is_active": "eq.true",
                "status": "eq.ready",
                "order": "completed_at.desc,id.desc",
                "limit": "1",
            },
        )
    if not rows:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Nenhuma versão pronta foi encontrada.")
    return int(rows[0]["id"])


def _ledger_params(filters: LedgerFilters, import_id: int, *, limit: int, cursor: int | None) -> dict[str, Any]:
    params: dict[str, Any] = {
        "select": (
            "id,import_id,version_number,is_active,period_start,period_end,file_name,source_ordinal,"
            "sheet_index,sheet_name,source_row,posting_date,account_code,reduced_code,account_description,"
            "result_center_code,batch_code,journal_entry_code,history_raw,debit,credit,running_balance,balance_side"
        ),
        "import_id": f"eq.{import_id}",
        "order": "source_ordinal.asc,id.asc",
        "limit": str(limit),
    }
    if cursor is not None:
        params["source_ordinal"] = f"gt.{cursor}"
    and_terms: list[str] = []
    if filters.date_from:
        params["posting_date"] = f"gte.{filters.date_from.isoformat()}"
    if filters.date_to:
        if filters.date_from:
            params.pop("posting_date", None)
            and_terms.extend(
                [
                    f"posting_date.gte.{filters.date_from.isoformat()}",
                    f"posting_date.lte.{filters.date_to.isoformat()}",
                ]
            )
        else:
            params["posting_date"] = f"lte.{filters.date_to.isoformat()}"
    exact_filters = {
        "account_code": filters.account_code,
        "reduced_code": filters.reduced_code,
        "result_center_code": filters.result_center,
        "batch_code": filters.batch_code,
        "journal_entry_code": filters.journal_entry_code,
    }
    for field_name, value in exact_filters.items():
        if value:
            params[field_name] = f"eq.{value.strip()}"
    if filters.history:
        params["history_normalized"] = f"ilike.*{normalize_history(filters.history)}*"
    amount_filter_present = filters.amount_min is not None or filters.amount_max is not None
    nature_field = filters.nature if filters.nature in {"debit", "credit"} else None
    if nature_field and amount_filter_present:
        and_terms.append(f"{nature_field}.gt.0")
        if filters.amount_min is not None:
            and_terms.append(f"{nature_field}.gte.{format(filters.amount_min, 'f')}")
        if filters.amount_max is not None:
            and_terms.append(f"{nature_field}.lte.{format(filters.amount_max, 'f')}")
    elif nature_field:
        params[nature_field] = "gt.0"
    elif amount_filter_present:
        debit_terms: list[str] = []
        credit_terms: list[str] = []
        if filters.amount_min is not None:
            value = format(filters.amount_min, "f")
            debit_terms.append(f"debit.gte.{value}")
            credit_terms.append(f"credit.gte.{value}")
        if filters.amount_max is not None:
            value = format(filters.amount_max, "f")
            debit_terms.append(f"debit.lte.{value}")
            credit_terms.append(f"credit.lte.{value}")
        params["or"] = f"(and({','.join(debit_terms)}),and({','.join(credit_terms)}))"
    if and_terms:
        params["and"] = f"({','.join(and_terms)})"
    return params


@router.get("/ledger", response_model=CursorPage)
async def query_ledger(
    request: Request,
    user: UserDependency,
    filters: Annotated[LedgerFilters, Query()],
) -> CursorPage:
    client = _client(request, user)
    import_id = await _resolve_import_id(client, filters.import_id)
    params = _ledger_params(filters, import_id, limit=filters.limit, cursor=filters.cursor)
    rows, total = await client.select("ledger_entries_ready", params=params, count=True)
    next_cursor = int(rows[-1]["source_ordinal"]) if len(rows) == filters.limit else None
    return CursorPage(items=rows, next_cursor=next_cursor, total=total)


def _csv_amount(value: Any) -> str:
    return str(value or "0.00").replace(".", ",")


def _csv_text(value: Any) -> str:
    text = str(value or "")
    if text.startswith(("=", "+", "-", "@", "\t", "\r")):
        return f"'{text}"
    return text


@router.get("/ledger/export.csv")
async def export_ledger_csv(
    request: Request,
    user: UserDependency,
    filters: Annotated[LedgerFilters, Query()],
) -> StreamingResponse:
    client = _client(request, user)
    import_id = await _resolve_import_id(client, filters.import_id)

    async def stream_csv() -> AsyncIterator[bytes]:
        yield "\ufeff".encode("utf-8")
        cursor: int | None = None
        first = True
        while True:
            params = _ledger_params(filters, import_id, limit=1000, cursor=cursor)
            rows, _ = await client.select("ledger_entries_ready", params=params)
            if not rows:
                break
            buffer = io.StringIO()
            writer = csv.writer(buffer, delimiter=";", lineterminator="\r\n")
            if first:
                writer.writerow(
                    [
                        "Data",
                        "Conta",
                        "Conta reduzida",
                        "Descrição da conta",
                        "Centro de resultado",
                        "Lote",
                        "Lançamento",
                        "Histórico",
                        "Débito",
                        "Crédito",
                        "Saldo acumulado",
                        "Natureza",
                        "Arquivo",
                        "Aba",
                        "Linha",
                    ]
                )
                first = False
            for row in rows:
                posting_date = date.fromisoformat(row["posting_date"]).strftime("%d/%m/%Y")
                writer.writerow(
                    [
                        posting_date,
                        _csv_text(row["account_code"]),
                        _csv_text(row["reduced_code"]),
                        _csv_text(row["account_description"]),
                        _csv_text(row["result_center_code"]),
                        _csv_text(row["batch_code"]),
                        _csv_text(row["journal_entry_code"]),
                        _csv_text(row["history_raw"]),
                        _csv_amount(row["debit"]),
                        _csv_amount(row["credit"]),
                        _csv_amount(row["running_balance"]),
                        _csv_text(row["balance_side"]),
                        _csv_text(row["file_name"]),
                        _csv_text(row["sheet_name"]),
                        row["source_row"],
                    ]
                )
            yield buffer.getvalue().encode("utf-8")
            if len(rows) < 1000:
                break
            cursor = int(rows[-1]["source_ordinal"])

    return StreamingResponse(
        stream_csv(),
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": 'attachment; filename="razao_filtrado.csv"'},
    )

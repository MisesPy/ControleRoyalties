from __future__ import annotations

import hashlib
import re
import time
import unicodedata
import zipfile
from collections.abc import Callable, Iterator, Sequence
from dataclasses import dataclass
from datetime import date, datetime
from decimal import ROUND_HALF_UP, Decimal, InvalidOperation
from pathlib import Path
from typing import Any, Protocol

from .models import (
    AccountSnapshot,
    IssueSeverity,
    LedgerEntry,
    ParseResult,
    ParseSummary,
    SheetSummary,
    ValidationIssue,
)

CENT = Decimal("0.01")
PERIOD_PATTERN = re.compile(
    r"^\s*(?P<start>\d{2}/\d{2}/\d{4})\s+(?:at[eé])\s+(?P<end>\d{2}/\d{2}/\d{4})\s*$",
    re.IGNORECASE,
)
CNPJ_PATTERN = re.compile(r"\d{2}\.?\d{3}\.?\d{3}/?\d{4}-?\d{2}")
ProgressCallback = Callable[[str, float, str, dict[str, Any] | None], None]


class SheetReader(Protocol):
    name: str
    row_count: int

    def iter_rows(self) -> Iterator[tuple[int, Sequence[Any]]]: ...


class WorkbookReader(Protocol):
    sheets: list[SheetReader]
    datemode: int | None

    def close(self) -> None: ...


@dataclass(slots=True)
class LayoutProfile:
    name: str
    date_col: int
    batch_col: int
    journal_col: int
    history_col: int
    result_center_col: int
    debit_col: int
    credit_col: int
    balance_col: int
    balance_side_col: int
    header_anchors: dict[str, int]


@dataclass(slots=True)
class _AccountState:
    snapshot: AccountSnapshot
    signed_balance: Decimal
    last_sheet_name: str
    last_source_row: int
    saw_total: bool = False


class _XlsSheet:
    def __init__(self, sheet: Any):
        self._sheet = sheet
        self.name = str(sheet.name)
        self.row_count = int(sheet.nrows)

    def iter_rows(self) -> Iterator[tuple[int, Sequence[Any]]]:
        for row_index in range(self._sheet.nrows):
            yield row_index, self._sheet.row_values(row_index)


class _XlsWorkbook:
    def __init__(self, path: Path):
        import xlrd

        self._book = xlrd.open_workbook(path, on_demand=True)
        self.datemode = int(self._book.datemode)
        self.sheets = [_XlsSheet(self._book.sheet_by_index(i)) for i in range(self._book.nsheets)]

    def close(self) -> None:
        self._book.release_resources()


class _XlsxSheet:
    def __init__(self, worksheet: Any):
        self._worksheet = worksheet
        self.name = str(worksheet.title)
        # O export do ERP declara incorretamente `A1:A1` no XML, embora as
        # abas tenham dezenas de milhares de linhas. Forçar o recálculo evita
        # que o modo read-only descarte todo o conteúdo real.
        worksheet.reset_dimensions()
        worksheet.calculate_dimension(force=True)
        self.row_count = int(worksheet.max_row or 0)

    def iter_rows(self) -> Iterator[tuple[int, Sequence[Any]]]:
        yield from enumerate(self._worksheet.iter_rows(values_only=True))


class _XlsxWorkbook:
    def __init__(self, path: Path):
        from openpyxl import load_workbook

        # Alguns ERPs gravam um pacote OOXML válido com extensão legada `.xls`.
        # Manter o handle aberto também é necessário para o streaming read-only.
        self._handle = path.open("rb")
        self._book = load_workbook(self._handle, read_only=True, data_only=True)
        self.datemode = None
        self.sheets = [_XlsxSheet(sheet) for sheet in self._book.worksheets]

    def close(self) -> None:
        self._book.close()
        self._handle.close()


def _open_workbook(path: Path) -> WorkbookReader:
    suffix = path.suffix.lower()
    if suffix not in {".xls", ".xlsx"}:
        raise ValueError("Formato não suportado. Envie um arquivo .xls ou .xlsx.")
    # Detecta o formato pelo conteúdo. Isso aceita exports OOXML do ERP que
    # chegam nomeados como `.xls`, sem relaxar a lista de extensões permitidas.
    if zipfile.is_zipfile(path):
        return _XlsxWorkbook(path)
    return _XlsWorkbook(path)


def normalize_label(value: Any) -> str:
    text = "" if value is None else str(value)
    text = unicodedata.normalize("NFKD", text)
    text = "".join(char for char in text if not unicodedata.combining(char))
    text = re.sub(r"[^A-Za-z0-9]+", " ", text).strip().upper()
    return re.sub(r"\s+", " ", text)


def normalize_history(value: str) -> str:
    text = unicodedata.normalize("NFKD", value)
    text = "".join(char for char in text if not unicodedata.combining(char))
    return re.sub(r"\s+", " ", text).strip().upper()


def clean_text(value: Any) -> str:
    if value is None:
        return ""
    if isinstance(value, float) and value.is_integer():
        return str(int(value))
    return re.sub(r"\s+", " ", str(value).replace("\u00a0", " ")).strip()


def parse_decimal(value: Any, *, allow_blank: bool = True) -> Decimal:
    if value is None or clean_text(value) == "":
        if allow_blank:
            return Decimal("0.00")
        raise ValueError("valor vazio")
    if isinstance(value, bool):
        raise ValueError("booleano não é valor monetário")
    if isinstance(value, (int, float, Decimal)):
        return Decimal(str(value)).quantize(CENT, rounding=ROUND_HALF_UP)

    text = clean_text(value)
    negative = text.startswith("(") and text.endswith(")")
    text = text.strip("()")
    text = re.sub(r"[^0-9,\.\-]", "", text)
    if not text or text in {"-", ".", ","}:
        if allow_blank:
            return Decimal("0.00")
        raise ValueError("valor inválido")
    if "," in text and "." in text:
        if text.rfind(",") > text.rfind("."):
            text = text.replace(".", "").replace(",", ".")
        else:
            text = text.replace(",", "")
    elif "," in text:
        text = text.replace(".", "").replace(",", ".")
    try:
        amount = Decimal(text)
    except InvalidOperation as exc:
        raise ValueError(f"valor monetário inválido: {value}") from exc
    if negative:
        amount = -amount
    return amount.quantize(CENT, rounding=ROUND_HALF_UP)


def parse_date(value: Any, *, datemode: int | None = None) -> date | None:
    if isinstance(value, datetime):
        return value.date()
    if isinstance(value, date):
        return value
    if isinstance(value, (float, int)) and datemode is not None and 20_000 <= float(value) <= 80_000:
        import xlrd

        return xlrd.xldate_as_datetime(float(value), datemode).date()
    text = clean_text(value)
    if not text:
        return None
    for fmt in ("%d/%m/%Y", "%Y-%m-%d"):
        try:
            return datetime.strptime(text, fmt).date()
        except ValueError:
            continue
    return None


def _value(row: Sequence[Any], index: int) -> Any:
    return row[index] if 0 <= index < len(row) else None


def _label_positions(row: Sequence[Any]) -> dict[str, int]:
    positions: dict[str, int] = {}
    for index, value in enumerate(row):
        label = normalize_label(value)
        if label:
            positions[label] = index
    return positions


def _find_position(positions: dict[str, int], *labels: str) -> int | None:
    for wanted in labels:
        normalized = normalize_label(wanted)
        if normalized in positions:
            return positions[normalized]
    return None


def _detect_layout(row: Sequence[Any]) -> tuple[LayoutProfile | None, list[str]]:
    positions = _label_positions(row)
    anchors = {
        "date": _find_position(positions, "Dt. Movto"),
        "batch": _find_position(positions, "Lote"),
        "journal": _find_position(positions, "Lanç", "Lanc"),
        "history": _find_position(positions, "C.P. Histórico", "C P Historico"),
        "result_center": _find_position(positions, "C. Result.", "C Result"),
        "debit": _find_position(positions, "Débito", "Debito"),
        "credit": _find_position(positions, "Crédito", "Credito"),
        "balance": _find_position(positions, "Saldo Acum.", "Saldo Acum"),
    }
    missing = [name for name, position in anchors.items() if position is None]
    if missing:
        return None, missing
    resolved = {key: int(value) for key, value in anchors.items() if value is not None}
    profile = LayoutProfile(
        name="razao_princ_c_result_v1",
        date_col=resolved["date"],
        batch_col=resolved["batch"],
        journal_col=resolved["journal"],
        history_col=resolved["history"] + 1,
        result_center_col=resolved["result_center"] - 1,
        debit_col=resolved["debit"] - 3,
        credit_col=resolved["credit"] - 1,
        balance_col=resolved["balance"] - 2,
        balance_side_col=resolved["balance"] + 1,
        header_anchors=resolved,
    )
    return profile, []


def _is_column_header(row: Sequence[Any]) -> bool:
    return any(normalize_label(value) == "DT MOVTO" for value in row)


def _find_label_index(row: Sequence[Any], *labels: str) -> int | None:
    wanted = {normalize_label(label) for label in labels}
    for index, value in enumerate(row):
        if normalize_label(value) in wanted:
            return index
    return None


def _signed_balance(amount: Decimal, side: str) -> Decimal:
    return amount if side == "D" else -amount


def _magnitude_and_side(signed: Decimal) -> tuple[Decimal, str]:
    if signed < 0:
        return (-signed).quantize(CENT), "C"
    return signed.quantize(CENT), "D"


def _hash_fields(*parts: str) -> str:
    return hashlib.sha256("\x1f".join(parts).encode("utf-8")).hexdigest()


def build_review_fingerprint(
    core_fingerprint: str,
    history_normalized: str,
    result_center_code: str,
) -> str:
    """Hash only fields that require approval when changed retroactively."""
    return _hash_fields(core_fingerprint, history_normalized, result_center_code)


def _extract_period(row: Sequence[Any]) -> tuple[date, date] | None:
    non_empty = [clean_text(value) for value in row if clean_text(value)]
    # Períodos aparecem em uma linha de cabeçalho curta. Restringir a busca
    # evita interpretar históricos com intervalos de datas como períodos
    # adicionais declarados no relatório.
    if len(non_empty) > 3:
        return None
    for text in non_empty:
        match = PERIOD_PATTERN.search(text)
        if match:
            return (
                datetime.strptime(match.group("start"), "%d/%m/%Y").date(),
                datetime.strptime(match.group("end"), "%d/%m/%Y").date(),
            )
        # Alguns exports substituem o acento de "até" por U+FFFD. A linha
        # ainda é inequívoca quando contém apenas o intervalo do cabeçalho.
        candidates = re.findall(r"\d{2}/\d{2}/\d{4}", text)
        if len(candidates) == 2 and re.fullmatch(
            r"\s*\d{2}/\d{2}/\d{4}\s+\S+\s+\d{2}/\d{2}/\d{4}\s*", text
        ):
            return (
                datetime.strptime(candidates[0], "%d/%m/%Y").date(),
                datetime.strptime(candidates[1], "%d/%m/%Y").date(),
            )
    return None


def _extract_company(row: Sequence[Any]) -> tuple[str, str] | None:
    cnpj_label = _find_label_index(row, "CNPJ")
    if cnpj_label is None:
        return None
    cnpj = ""
    for value in row[cnpj_label + 1 :]:
        match = CNPJ_PATTERN.search(clean_text(value))
        if match:
            cnpj = re.sub(r"\D", "", match.group(0))
            break
    if not cnpj:
        return None
    company_name = ""
    for value in row[:cnpj_label]:
        text = clean_text(value)
        if text and normalize_label(text) != "CNPJ":
            company_name = text
            break
    return company_name, cnpj


def parse_razao(path: str | Path, progress: ProgressCallback | None = None) -> ParseResult:
    started = time.perf_counter()
    file_path = Path(path)
    summary = ParseSummary(filename=file_path.name)
    result = ParseResult(summary=summary)

    def report(stage: str, percent: float, message: str, details: dict[str, Any] | None = None) -> None:
        if progress:
            progress(stage, max(0.0, min(percent, 100.0)), message, details)

    report("parsing", 2, "Abrindo o arquivo e identificando as abas", None)
    try:
        workbook = _open_workbook(file_path)
    except Exception as exc:
        result.issues.append(
            ValidationIssue(
                IssueSeverity.ERROR,
                "workbook_open_failed",
                f"Não foi possível abrir o arquivo: {exc}",
            )
        )
        summary.elapsed_seconds = round(time.perf_counter() - started, 3)
        return result

    total_physical_rows = sum(sheet.row_count for sheet in workbook.sheets)
    summary.physical_rows = total_physical_rows
    layout: LayoutProfile | None = None
    current_account_code: str | None = None
    account_states: dict[str, _AccountState] = {}
    company_names: set[str] = set()
    cnpjs: set[str] = set()
    periods: set[tuple[date, date]] = set()
    pending_period: tuple[date, date] | None = None
    result_centers: set[str] = set()
    processed_rows = 0
    source_ordinal = 0
    debit_total = Decimal("0.00")
    credit_total = Decimal("0.00")
    abort_for_schema = False

    try:
        for sheet_index, sheet in enumerate(workbook.sheets):
            pending_period = None
            sheet_summary = SheetSummary(sheet_index, sheet.name, sheet.row_count)
            result.sheets.append(sheet_summary)
            report(
                "parsing",
                5 + (processed_rows / max(total_physical_rows, 1)) * 55,
                f"Lendo a aba {sheet_index + 1} de {len(workbook.sheets)}: {sheet.name}",
                {"sheet_name": sheet.name, "sheet_index": sheet_index},
            )
            for row_index, row in sheet.iter_rows():
                processed_rows += 1
                if processed_rows % 2_500 == 0:
                    report(
                        "parsing",
                        5 + (processed_rows / max(total_physical_rows, 1)) * 55,
                        f"Processando {processed_rows:,} de {total_physical_rows:,} linhas",
                        {
                            "processed_rows": processed_rows,
                            "total_rows": total_physical_rows,
                        },
                    )

                if not any(clean_text(value) for value in row):
                    sheet_summary.blank_rows += 1
                    summary.blank_row_count += 1
                    continue

                period = _extract_period(row)
                if period:
                    # O ERP pode emitir uma linha de intervalo dentro do
                    # bloco de uma conta. Confirmamos o período apenas quando
                    # a linha de colunas inicia uma nova página.
                    pending_period = period

                company = _extract_company(row)
                if company:
                    company_name, cnpj = company
                    if company_name:
                        company_names.add(company_name)
                    cnpjs.add(cnpj)

                if _is_column_header(row):
                    if pending_period:
                        periods.add(pending_period)
                        summary.report_header_count += 1
                        pending_period = None
                    sheet_summary.header_rows += 1
                    summary.column_header_count += 1
                    detected, missing = _detect_layout(row)
                    if layout is None:
                        if detected is None:
                            translated = {
                                "result_center": "C. Result.",
                                "date": "Dt. Movto",
                                "batch": "Lote",
                                "journal": "Lanç",
                                "history": "C.P. Histórico",
                                "debit": "Débito",
                                "credit": "Crédito",
                                "balance": "Saldo Acum.",
                            }
                            labels = ", ".join(translated.get(item, item) for item in missing)
                            result.issues.append(
                                ValidationIssue(
                                    IssueSeverity.ERROR,
                                    "missing_required_columns",
                                    f"Layout não suportado. Colunas obrigatórias ausentes: {labels}.",
                                    sheet.name,
                                    row_index + 1,
                                )
                            )
                            abort_for_schema = True
                            break
                        layout = detected
                        summary.schema_profile = layout.name
                    elif detected is not None:
                        for key, position in detected.header_anchors.items():
                            previous = layout.header_anchors.get(key)
                            if previous is not None and previous != position:
                                result.issues.append(
                                    ValidationIssue(
                                        IssueSeverity.ERROR,
                                        "layout_changed_mid_file",
                                        f"A posição de {key} mudou dentro do arquivo.",
                                        sheet.name,
                                        row_index + 1,
                                    )
                                )
                    continue

                account_label = _find_label_index(row, "Conta Contábil", "Conta Contabil")
                if account_label is not None:
                    pending_period = None
                    sheet_summary.account_header_rows += 1
                    summary.account_header_count += 1
                    account_code = clean_text(_value(row, account_label + 4))
                    description = clean_text(_value(row, account_label + 14))
                    reduced_label = _find_label_index(row, "Cta Red")
                    opening_label = _find_label_index(row, "Saldo Ant")
                    reduced_code = (
                        clean_text(_value(row, (reduced_label or 0) + 4)) if reduced_label is not None else ""
                    )
                    opening_balance = (
                        parse_decimal(_value(row, opening_label + 2)) if opening_label is not None else Decimal("0.00")
                    )
                    opening_side = (
                        clean_text(_value(row, opening_label + 5)).upper() if opening_label is not None else "D"
                    )
                    if opening_side not in {"D", "C"}:
                        opening_side = "D"
                    if not account_code:
                        result.issues.append(
                            ValidationIssue(
                                IssueSeverity.ERROR,
                                "missing_account_code",
                                "Cabeçalho de conta sem código contábil.",
                                sheet.name,
                                row_index + 1,
                                "account_code",
                            )
                        )
                        continue
                    current_account_code = account_code
                    signed_opening = _signed_balance(opening_balance, opening_side)
                    existing = account_states.get(account_code)
                    if existing is None:
                        snapshot = AccountSnapshot(
                            account_code=account_code,
                            description=description,
                            reduced_code=reduced_code,
                            opening_balance=opening_balance,
                            opening_side=opening_side,
                            closing_balance=opening_balance,
                            closing_side=opening_side,
                            first_sheet_name=sheet.name,
                            first_source_row=row_index + 1,
                        )
                        account_states[account_code] = _AccountState(
                            snapshot=snapshot,
                            signed_balance=signed_opening,
                            last_sheet_name=sheet.name,
                            last_source_row=row_index + 1,
                        )
                    else:
                        if normalize_history(existing.snapshot.description) != normalize_history(description):
                            result.issues.append(
                                ValidationIssue(
                                    IssueSeverity.ERROR,
                                    "account_description_conflict",
                                    f"A conta {account_code} possui descrições divergentes no mesmo arquivo.",
                                    sheet.name,
                                    row_index + 1,
                                    "description",
                                )
                            )
                        if existing.snapshot.reduced_code != reduced_code:
                            result.issues.append(
                                ValidationIssue(
                                    IssueSeverity.ERROR,
                                    "account_reduced_code_conflict",
                                    f"A conta {account_code} possui contas reduzidas divergentes.",
                                    sheet.name,
                                    row_index + 1,
                                    "reduced_code",
                                )
                            )
                        if abs(existing.signed_balance - signed_opening) > CENT:
                            result.issues.append(
                                ValidationIssue(
                                    IssueSeverity.ERROR,
                                    "account_balance_discontinuity",
                                    f"Saldo anterior da conta {account_code} não continua o saldo da página anterior.",
                                    sheet.name,
                                    row_index + 1,
                                    "opening_balance",
                                )
                            )
                    continue

                if layout is None:
                    continue

                total_label = _find_label_index(row, "Total")
                if total_label is not None and normalize_label(_value(row, total_label)).startswith("TOTAL"):
                    pending_period = None
                    summary.total_row_count += 1
                    if current_account_code and current_account_code in account_states:
                        state = account_states[current_account_code]
                        try:
                            reported_debit = parse_decimal(_value(row, layout.debit_col))
                            reported_credit = parse_decimal(_value(row, layout.credit_col))
                            if (
                                abs(reported_debit - state.snapshot.total_debit) > CENT
                                or abs(reported_credit - state.snapshot.total_credit) > CENT
                            ):
                                result.issues.append(
                                    ValidationIssue(
                                        IssueSeverity.ERROR,
                                        "account_total_mismatch",
                                        f"Totais da conta {current_account_code} não conciliam com seus lançamentos.",
                                        sheet.name,
                                        row_index + 1,
                                    )
                                )
                            state.saw_total = True
                        except ValueError as exc:
                            result.issues.append(
                                ValidationIssue(
                                    IssueSeverity.ERROR,
                                    "invalid_account_total",
                                    str(exc),
                                    sheet.name,
                                    row_index + 1,
                                )
                            )
                    continue

                posting_date = parse_date(_value(row, layout.date_col), datemode=workbook.datemode)
                if posting_date is None:
                    continue
                pending_period = None
                if not current_account_code or current_account_code not in account_states:
                    result.issues.append(
                        ValidationIssue(
                            IssueSeverity.ERROR,
                            "transaction_without_account",
                            "Lançamento encontrado antes da identificação da conta.",
                            sheet.name,
                            row_index + 1,
                        )
                    )
                    continue

                state = account_states[current_account_code]
                batch_code = clean_text(_value(row, layout.batch_col))
                journal_code = clean_text(_value(row, layout.journal_col))
                history_raw = clean_text(_value(row, layout.history_col))
                result_center = clean_text(_value(row, layout.result_center_col))
                balance_side = clean_text(_value(row, layout.balance_side_col)).upper()
                try:
                    debit = parse_decimal(_value(row, layout.debit_col))
                    credit = parse_decimal(_value(row, layout.credit_col))
                    running_balance = parse_decimal(_value(row, layout.balance_col), allow_blank=False)
                except ValueError as exc:
                    result.issues.append(
                        ValidationIssue(
                            IssueSeverity.ERROR,
                            "invalid_numeric_value",
                            str(exc),
                            sheet.name,
                            row_index + 1,
                        )
                    )
                    continue

                required_text = {
                    "batch_code": batch_code,
                    "journal_entry_code": journal_code,
                    "history": history_raw,
                    "result_center": result_center,
                }
                for field_name, field_value in required_text.items():
                    if not field_value:
                        result.issues.append(
                            ValidationIssue(
                                IssueSeverity.ERROR,
                                f"missing_{field_name}",
                                f"Campo obrigatório ausente: {field_name}.",
                                sheet.name,
                                row_index + 1,
                                field_name,
                            )
                        )
                if debit < 0 or credit < 0:
                    result.issues.append(
                        ValidationIssue(
                            IssueSeverity.ERROR,
                            "negative_debit_or_credit",
                            "Débito e crédito devem ser não negativos.",
                            sheet.name,
                            row_index + 1,
                        )
                    )
                expected_signed = (state.signed_balance + debit - credit).quantize(CENT)
                if balance_side not in {"D", "C"}:
                    # O relatório deixa a natureza vazia quando o saldo chega
                    # exatamente a zero. Nesse caso não há ambiguidade de
                    # sinal; mantemos a natureza esperada para serialização.
                    if running_balance == Decimal("0.00"):
                        balance_side = "C" if expected_signed < 0 else "D"
                    else:
                        result.issues.append(
                            ValidationIssue(
                                IssueSeverity.ERROR,
                                "invalid_balance_side",
                                "Natureza do saldo deve ser D ou C.",
                                sheet.name,
                                row_index + 1,
                                "balance_side",
                            )
                        )
                        balance_side = "D"

                actual_signed = _signed_balance(running_balance, balance_side)
                if abs(expected_signed - actual_signed) > CENT:
                    result.issues.append(
                        ValidationIssue(
                            IssueSeverity.ERROR,
                            "running_balance_mismatch",
                            f"Saldo acumulado da conta {current_account_code} não concilia com débito/crédito.",
                            sheet.name,
                            row_index + 1,
                            "running_balance",
                        )
                    )

                source_ordinal += 1
                normalized_history = normalize_history(history_raw)
                core_fingerprint = _hash_fields(
                    current_account_code,
                    posting_date.isoformat(),
                    batch_code,
                    journal_code,
                    format(debit, "f"),
                    format(credit, "f"),
                )
                review_fingerprint = build_review_fingerprint(
                    core_fingerprint,
                    normalized_history,
                    result_center,
                )
                content_fingerprint = _hash_fields(
                    core_fingerprint,
                    normalized_history,
                    result_center,
                    format(running_balance, "f"),
                    balance_side,
                )
                result.entries.append(
                    LedgerEntry(
                        source_ordinal=source_ordinal,
                        sheet_index=sheet_index,
                        sheet_name=sheet.name,
                        source_row=row_index + 1,
                        account_code=current_account_code,
                        posting_date=posting_date,
                        batch_code=batch_code,
                        journal_entry_code=journal_code,
                        history_raw=history_raw,
                        history_normalized=normalized_history,
                        result_center_code=result_center,
                        debit=debit,
                        credit=credit,
                        running_balance=running_balance,
                        balance_side=balance_side,
                        core_fingerprint=core_fingerprint,
                        review_fingerprint=review_fingerprint,
                        content_fingerprint=content_fingerprint,
                    )
                )
                state.signed_balance = actual_signed
                state.last_sheet_name = sheet.name
                state.last_source_row = row_index + 1
                state.snapshot.total_debit += debit
                state.snapshot.total_credit += credit
                state.snapshot.closing_balance = running_balance
                state.snapshot.closing_side = balance_side
                state.snapshot.transaction_count += 1
                debit_total += debit
                credit_total += credit
                result_centers.add(result_center)
                sheet_summary.transaction_rows += 1

            if abort_for_schema:
                break
    finally:
        workbook.close()

    summary.elapsed_seconds = round(time.perf_counter() - started, 3)
    if abort_for_schema:
        report("rejected", 100, "Arquivo rejeitado por incompatibilidade de layout", None)
        return result

    report("validating", 64, "Validando empresa, período e conciliação contábil", None)
    if len(company_names) != 1:
        result.issues.append(
            ValidationIssue(
                IssueSeverity.ERROR,
                "company_inconsistent",
                "O arquivo deve identificar exatamente uma empresa de forma consistente.",
            )
        )
    else:
        summary.company_name = next(iter(company_names))
    if len(cnpjs) != 1:
        result.issues.append(
            ValidationIssue(
                IssueSeverity.ERROR,
                "cnpj_inconsistent",
                "O arquivo deve identificar exatamente um CNPJ de forma consistente.",
            )
        )
    else:
        summary.cnpj = next(iter(cnpjs))
    if len(periods) != 1:
        result.issues.append(
            ValidationIssue(
                IssueSeverity.ERROR,
                "period_inconsistent",
                "O arquivo deve identificar exatamente um período de forma consistente.",
            )
        )
    else:
        summary.period_start, summary.period_end = next(iter(periods))

    if summary.period_start and summary.period_end:
        for entry in result.entries:
            if not (summary.period_start <= entry.posting_date <= summary.period_end):
                result.issues.append(
                    ValidationIssue(
                        IssueSeverity.ERROR,
                        "date_outside_period",
                        "Data do lançamento fora do período declarado.",
                        entry.sheet_name,
                        entry.source_row,
                        "posting_date",
                    )
                )
                if sum(issue.code == "date_outside_period" for issue in result.issues) >= 20:
                    break

    result.accounts = [state.snapshot for state in account_states.values()]
    summary.transaction_count = len(result.entries)
    summary.account_count = len(result.accounts)
    summary.result_center_count = len({center for center in result_centers if center})
    summary.debit_total = debit_total.quantize(CENT)
    summary.credit_total = credit_total.quantize(CENT)
    summary.debit_credit_delta = (summary.debit_total - summary.credit_total).quantize(CENT)

    if summary.transaction_count == 0:
        result.issues.append(
            ValidationIssue(
                IssueSeverity.ERROR,
                "no_transactions",
                "Nenhum lançamento contábil foi reconhecido.",
            )
        )
    if summary.account_count == 0:
        result.issues.append(ValidationIssue(IssueSeverity.ERROR, "no_accounts", "Nenhuma conta foi reconhecida."))
    if abs(summary.debit_credit_delta) > CENT:
        result.issues.append(
            ValidationIssue(
                IssueSeverity.ERROR,
                "debit_credit_unbalanced",
                f"Débitos e créditos diferem em {summary.debit_credit_delta}.",
            )
        )
    accounts_without_total = [
        code for code, state in account_states.items() if state.snapshot.transaction_count > 0 and not state.saw_total
    ]
    if accounts_without_total:
        result.issues.append(
            ValidationIssue(
                IssueSeverity.WARNING,
                "accounts_without_total_row",
                f"{len(accounts_without_total)} conta(s) não apresentaram linha de total explícita.",
            )
        )

    summary.elapsed_seconds = round(time.perf_counter() - started, 3)
    if result.is_valid:
        report(
            "validated",
            72,
            f"Arquivo validado: {summary.transaction_count:,} lançamentos e {summary.account_count:,} contas",
            summary.to_dict(),
        )
    else:
        report(
            "rejected",
            100,
            "Arquivo rejeitado pelas validações contábeis",
            result.to_preview_dict(),
        )
    return result

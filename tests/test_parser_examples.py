from collections import Counter
from functools import cache
from pathlib import Path

import pytest
from app.parser import parse_razao
from app.parser.models import ParseResult

EXAMPLES = Path(r"C:\Users\otvco\Downloads\05_Planilhas")
INVALID_FILE = EXAMPLES / "Relatorio_RAZAO_PRINC_07_07_2026.xls"
VALID_FILE = EXAMPLES / "Relatorio_RAZAO_PRINC_07_07_2026 (1).xls"
CURRENT_FILE = Path(r"C:\Users\otvco\Downloads\Relatorio_RAZAO_PRINC_08_08_2026.xls")
PREVIOUS_CURRENT_FILE = Path(r"C:\Users\otvco\Downloads\Relatorio_RAZAO_PRINC_08_08_2026 (1).xls")


@cache
def parse_example(path: Path) -> ParseResult:
    return parse_razao(path)


@pytest.mark.integration
@pytest.mark.skipif(not INVALID_FILE.exists(), reason="arquivo de exemplo inválido não disponível")
def test_file_without_result_center_is_rejected() -> None:
    result = parse_example(INVALID_FILE)
    assert not result.is_valid
    assert any(issue.code == "missing_required_columns" and "C. Result." in issue.message for issue in result.issues)


@pytest.mark.integration
@pytest.mark.skipif(not VALID_FILE.exists(), reason="arquivo de exemplo válido não disponível")
def test_valid_reference_file_reconciles_exactly() -> None:
    result = parse_example(VALID_FILE)
    errors = [issue.to_dict() for issue in result.issues if issue.severity == "error"]
    assert result.is_valid, errors[:20]
    assert result.summary.physical_rows == 137_153
    assert result.summary.transaction_count == 63_187
    assert result.summary.account_count == 243
    assert result.summary.result_center_count == 44
    assert result.summary.period_start.isoformat() == "2026-04-01"
    assert result.summary.period_end.isoformat() == "2026-06-30"
    assert str(result.summary.debit_total) == "164316808.82"
    assert str(result.summary.credit_total) == "164316808.82"
    assert str(result.summary.debit_credit_delta) == "0.00"
    assert result.entries[26_873].sheet_name == "Page 2"
    assert result.entries[26_873].account_code
    assert result.entries[54_914].sheet_name == "Page 3"
    assert result.entries[54_914].account_code


@pytest.mark.integration
@pytest.mark.skipif(not CURRENT_FILE.exists(), reason="arquivo atual n\u00e3o dispon\u00edvel")
def test_current_file_with_embedded_period_rows_validates() -> None:
    result = parse_example(CURRENT_FILE)
    errors = [issue.to_dict() for issue in result.issues if issue.severity == "error"]
    assert result.is_valid, errors[:20]
    assert result.summary.transaction_count == 140_512
    assert result.summary.account_count == 269
    assert result.summary.result_center_count == 46
    assert result.summary.period_start.isoformat() == "2026-01-01"
    assert result.summary.period_end.isoformat() == "2026-07-31"
    assert str(result.summary.debit_total) == "376785361.22"
    assert str(result.summary.credit_total) == "376785361.22"
    assert str(result.summary.debit_credit_delta) == "0.00"


@pytest.mark.integration
@pytest.mark.skipif(
    not CURRENT_FILE.exists() or not PREVIOUS_CURRENT_FILE.exists(),
    reason="par de arquivos cumulativos não disponível",
)
def test_real_cumulative_files_have_expected_retroactive_review_boundary() -> None:
    previous = parse_example(PREVIOUS_CURRENT_FILE)
    current = parse_example(CURRENT_FILE)
    assert previous.is_valid
    assert current.is_valid

    current_overlap = [
        entry
        for entry in current.entries
        if previous.summary.period_start <= entry.posting_date <= previous.summary.period_end
    ]
    current_new_period = [entry for entry in current.entries if entry.posting_date > previous.summary.period_end]

    assert len(previous.entries) == 117_757
    assert len(current_overlap) == 117_757
    assert len(current_new_period) == 22_755
    assert Counter(entry.core_fingerprint for entry in previous.entries) == Counter(
        entry.core_fingerprint for entry in current_overlap
    )

    previous_material = Counter(entry.review_fingerprint for entry in previous.entries)
    current_material = Counter(entry.review_fingerprint for entry in current_overlap)
    material_matches = sum((previous_material & current_material).values())
    assert len(previous.entries) - material_matches == 2_568
    assert len(current_overlap) - material_matches == 2_568

    previous_content = Counter(entry.content_fingerprint for entry in previous.entries)
    current_content = Counter(entry.content_fingerprint for entry in current_overlap)
    content_matches = sum((previous_content & current_content).values())
    derived_only = material_matches - content_matches
    assert derived_only == 38_059

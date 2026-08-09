from app.parser.razao import _extract_period


def test_period_extraction_accepts_report_header() -> None:
    assert _extract_period(["01/01/2026 at\u00e9 31/07/2026"]) is not None
    assert _extract_period(["01/01/2026 \ufffd 31/07/2026"]) is not None


def test_period_extraction_ignores_date_ranges_inside_ledger_rows() -> None:
    assert _extract_period(
        ["06/04/2026", "300", "71", "Historico 06/04/2026 ate 10/04/2026", "01.02.01.01"]
    ) is None

from decimal import Decimal

from app.parser.razao import _hash_fields, build_review_fingerprint, normalize_history, parse_decimal


def test_parse_decimal_accepts_brazilian_and_native_formats() -> None:
    assert parse_decimal("16.000,00") == Decimal("16000.00")
    assert parse_decimal("930236.56") == Decimal("930236.56")
    assert parse_decimal(95.7) == Decimal("95.70")
    assert parse_decimal("(1.234,50)") == Decimal("-1234.50")


def test_normalize_history_removes_accents_and_extra_spaces() -> None:
    assert normalize_history("  Crédito   de táxi  ") == "CREDITO DE TAXI"


def test_review_fingerprint_ignores_running_balance_but_tracks_material_fields() -> None:
    core = _hash_fields("1.1.1", "2026-01-10", "10", "20", "100.00", "0.00")
    review = build_review_fingerprint(core, "PAGAMENTO", "01")
    balance_changed = _hash_fields(core, "PAGAMENTO", "01", "150.00", "D")
    another_balance = _hash_fields(core, "PAGAMENTO", "01", "250.00", "D")

    assert review == build_review_fingerprint(core, "PAGAMENTO", "01")
    assert balance_changed != another_balance
    assert review != build_review_fingerprint(core, "PAGAMENTO ALTERADO", "01")
    assert review != build_review_fingerprint(core, "PAGAMENTO", "02")

"""Boundary and checksum-path tests for the Bulgarian identifier and text rules (TP06).

Every value is synthetic: digits chosen to satisfy the published checksums, not anyone's number.
"""

from datetime import date

import pytest

from docscan_bg import identifiers as ids
from docscan_bg import text

# test-quality: synthetic the published BNB documentation example IBAN, not an account
BG_IBAN = "BG80BNBG96611020345678"


def _reference_eik9(v):
    """The published ЕИК/БУЛСТАТ check digit, step by step (weights 1..8, then 3..10)."""
    first = sum(int(d) * w for d, w in zip(v[:8], range(1, 9), strict=True)) % 11
    if first != 10:
        return first
    second = sum(int(d) * w for d, w in zip(v[:8], range(3, 11), strict=True)) % 11
    return 0 if second == 10 else second


def _reference_eik13(v):
    first = sum(int(d) * w for d, w in zip(v[8:12], (2, 7, 3, 5), strict=True)) % 11
    if first != 10:
        return first
    second = sum(int(d) * w for d, w in zip(v[8:12], (4, 9, 5, 7), strict=True)) % 11
    return 0 if second == 10 else second


# ---- ЕГН -----------------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("value", "expected"),
    [
        ("8001150000", date(1980, 1, 15)),  # a two-digit day; test-quality: synthetic
        ("8012010000", date(1980, 12, 1)),  # month 12, last 1900s month; test-quality: synthetic
        ("8032010000", date(1880, 12, 1)),  # month 32 is the last 1800s month (21 + 11)
        ("8021010000", date(1880, 1, 1)),
        ("0052010000", date(2000, 12, 1)),  # month 52 is the last 2000s month (41 + 11)
        ("0041010000", date(2000, 1, 1)),
        ("8013010000", None),
        ("8020010000", None),
        ("8033010000", None),
        ("8040010000", None),
        ("8053010000", None),
        ("8000010000", None),
    ],
)
def test_egn_birth_date_month_and_day_boundaries(value, expected):
    assert ids.egn_birth_date(value) == expected


def test_egn_check_digit_zero_when_the_weighted_remainder_is_ten():
    # 2*8+4*0+8*0+5*1+10*0+9*1+7*0+3*3+6*8 = 87 = 10 (mod 11): the check digit is 0, not 10, 1 or 11
    assert ids.egn_check_digit("800101038") == 0
    assert ids.is_valid_egn("8001010380")  # test-quality: synthetic
    assert not ids.is_valid_egn("8001010381")


# ---- ЛНЧ -----------------------------------------------------------------------------------


@pytest.mark.parametrize("value", ["100000000X", "١٠٠٠٠٠٠٠٠١", "100000000", "10000000011", ""])
def test_lnch_rejects_non_ascii_non_digit_and_wrong_length(value):
    assert ids.is_valid_lnch(value) is False


# ---- ЕИК / БУЛСТАТ ------------------------------------------------------------------------


@pytest.mark.parametrize(
    "value",
    [
        "637129269",  # first pass (weights 1..8), remainder below 10
        "229736382",  # first pass gives 10: second pass (weights 3..10)
        "726357120",  # both passes give 10: the check digit is 0
    ],
)
def test_eik9_each_checksum_path_accepts_the_right_digit_only(value):
    assert ids.is_valid_eik(value)
    for wrong in "0123456789":
        if wrong != value[8]:
            assert not ids.is_valid_eik(value[:8] + wrong)


@pytest.mark.parametrize(
    "value",
    [
        "6371292691232",  # last digit from the first pass
        "6371292699995",  # first pass gives 10: weights 4, 9, 5, 7
        "6371292690940",  # both passes give 10: the check digit is 0
    ],
)
def test_eik13_each_checksum_path_accepts_the_right_digit_only(value):
    assert ids.is_valid_eik(value)
    for wrong in "0123456789":
        if wrong != value[12]:
            assert not ids.is_valid_eik(value[:12] + wrong)


def test_eik_matches_the_published_algorithm_over_a_sweep_of_synthetic_numbers():
    for n in range(1500):
        body = f"{(n * 7919 + 10_000_019) % 10**8:08d}"  # spread over the whole 8-digit range
        nine = body + str(_reference_eik9(body))
        assert ids.is_valid_eik(nine)
        tail = f"{(n * 104_729) % 1000:03d}"
        thirteen = nine + tail + str(_reference_eik13(nine + tail))
        assert ids.is_valid_eik(thirteen)
        # the 13-digit number needs both checks: a wrong 9th or 13th digit is refused
        assert not ids.is_valid_eik(thirteen[:12] + str((int(thirteen[12]) + 1) % 10))
        assert not ids.is_valid_eik(body + str((int(nine[8]) + 1) % 10) + thirteen[9:])


@pytest.mark.parametrize("value", ["", "12345678", "1234567890", "12345678901", "123456789012"])
def test_eik_refuses_every_other_length(value):
    assert ids.is_valid_eik(value) is False


# ---- repair --------------------------------------------------------------------------------


def test_repair_leaves_an_unfixable_value_exactly_as_compacted():
    r = ids.repair_digits("8001 010007", ids.is_valid_egn)
    assert r == ids.Repair("8001010007", False, False)


# ---- Bulgarian IBAN repair (text.py) -------------------------------------------------------


@pytest.mark.parametrize(
    "garbled",
    [
        "BC80BNBG96611020345678",  # the G of BG read as C
        "B680BNBG96611020345678",  # ... or as 6
        "BGBOBNBG96611020345678",  # check digits 8 and 0 read as B and O (index 2 and 3)
        "BG80BNBGg6611020345678",  # first branch digit (index 8)
        "BG80BNBG9661lO20345678",  # last branch/type digits (index 12 and 13)
    ],
)
def test_iban_digit_repair_fixes_lookalikes_in_the_check_and_branch_positions(garbled):
    assert text.iban_digit_repair(garbled) == BG_IBAN


@pytest.mark.parametrize(
    "value",
    [
        "BG80BNBG966110Z0345678",  # the account part is alphanumeric: never repaired
        "XC80BNBG96611020345678",  # only a leading B is read as the start of BG
        "GB82WEST12345698765432",  # test-quality: synthetic registry example, another country
        "BG80BNBG9661102034567",  # one character short
        "",
    ],
)
def test_iban_digit_repair_refuses_what_it_may_not_touch(value):
    assert text.iban_digit_repair(value) is None


# ---- scripts of a text layer ---------------------------------------------------------------


@pytest.mark.parametrize(
    ("ch", "known"),
    [
        ("я", True), ("Ѐ", True), ("ӿ", True), ("a", True), ("7", True), ("À", True),
        ("ɏ", True), ("ͻ", False), ("Ԁ", False), ("¿", False), ("ɐ", False), ("中", False),
    ],
)  # fmt: skip
def test_is_known_letter_covers_cyrillic_and_latin_ranges_inclusively(ch, known):
    assert text.is_known_letter(ch) is known

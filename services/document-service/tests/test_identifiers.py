from datetime import date

import pytest

from docscan_bg import identifiers as ids


def test_egn_hand_checked_numbers():
    # same vectors as libs/validation IdentifiersTest
    assert ids.is_valid_egn("8001010008")
    assert ids.is_valid_egn("7501020018")


@pytest.mark.parametrize(
    "value",
    ["8001010009", "800101000", "80010100O8", "8013010000", "8002300000", "٨٠٠١٠١٠٠٠٨"],
)
def test_egn_rejects_bad_values(value):
    assert not ids.is_valid_egn(value)


def test_egn_century_from_month():
    assert ids.egn_birth_date("8001010008") == date(1980, 1, 1)
    # test-quality: synthetic birth-date vector (century 20 month code), no real person
    assert ids.egn_birth_date("0541010000") == date(2005, 1, 1)
    assert ids.egn_birth_date("9921010000") == date(1899, 1, 1)


def test_egn_every_single_digit_change_is_detected():
    valid = "8001010008"
    for i in range(9):
        for d in "0123456789":
            if d == valid[i]:
                continue
            assert not ids.is_valid_egn(valid[:i] + d + valid[i + 1 :])


def test_eik_nine_and_thirteen_digits():
    assert ids.is_valid_eik("831650349")
    assert not ids.is_valid_eik("831650348")
    assert not ids.is_valid_eik("83165034X")
    base = "831650349001"
    rem = sum(int(base[8 + i]) * w for i, w in enumerate((2, 7, 3, 5))) % 11
    check = 0 if rem == 10 else rem
    assert ids.is_valid_eik(base + str(check))
    assert not ids.is_valid_eik(base + str((check + 1) % 10))


def test_lnch():
    assert ids.is_valid_lnch("1000000001")
    # test-quality: synthetic invalid LNCh vector that happens to pass the EGN checksum
    assert not ids.is_valid_lnch("1000000002")


def test_iban():
    # test-quality: synthetic the published IBAN example vector, it must stay valid
    assert ids.is_valid_iban("BG80BNBG96611020345678")
    # test-quality: synthetic the published IBAN example vector in print format
    assert ids.is_bulgarian_iban("BG80 BNBG 9661 1020 3456 78")
    # test-quality: synthetic the published GB IBAN example vector, it must stay valid
    assert ids.is_valid_iban("GB82WEST12345698765432")
    # test-quality: synthetic the published GB IBAN example vector, it must stay valid
    assert not ids.is_bulgarian_iban("GB82WEST12345698765432")
    assert not ids.is_valid_iban("BG81BNBG96611020345678")


def test_repair_accepts_clean_value_unchanged():
    r = ids.repair_digits("8001010008", ids.is_valid_egn)
    assert r == ids.Repair("8001010008", True, False)


def test_repair_strips_separators():
    r = ids.repair_digits("800101 0008", ids.is_valid_egn)
    assert r.valid
    assert r.repaired
    assert r.value == "8001010008"


def test_repair_fixes_letter_lookalikes():
    # O for 0 and B for 8, as an OCR engine would misread them
    r = ids.repair_digits("8OO1O1OOOB", ids.is_valid_egn)
    assert r.valid
    assert r.repaired
    assert r.value == "8001010008"


def test_repair_never_invents_a_value():
    # a wrong digit (not a lookalike) must stay invalid
    r = ids.repair_digits("8001010007", ids.is_valid_egn)
    assert not r.valid
    assert not r.repaired


def test_personal_id_accepts_egn_and_lnch_only():
    assert ids.is_valid_personal_id("8001010008")
    assert ids.is_valid_personal_id("1000000001")
    # test-quality: synthetic invalid LNCh vector that happens to pass the EGN checksum
    assert not ids.is_valid_personal_id("1000000002")
    assert not ids.is_valid_personal_id("12345")

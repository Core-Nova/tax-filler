import random
from functools import partial

import pytest

from docscan.pipeline.extract import (
    VERIFIED_CAP,
    FieldResult,
    anchor_slack,
    cap_unverified,
    extract,
    find_anchor,
    gap_filter,
    parse_date,
    parse_money,
    parse_value,
    region_words,
)
from docscan.pipeline.templates import FieldSpec, OcrHints, parse_template
from docscan.pipeline.words import PageWords, group_lines
from docscan_bg.samples import make_iban

from .conftest import word
from .test_templates import GOOD

EGN = "8001010008"
EIK = "831605806"


def spec(**kw) -> FieldSpec:
    base = {"key": "f", "anchors": ("Етикет",), "region": "right_of", "type": "text"}
    base.update(kw)
    return FieldSpec(**base)


def words(*tokens, y=0.1, conf=1.0, start=0.1, step=0.03):
    return [word(t, start + i * step, y, w=0.025, conf=conf) for i, t in enumerate(tokens)]


# --------------------------------------------------------------------------- parsing


@pytest.mark.parametrize(
    ("raw", "expected"),
    [
        ("12 345,67", "12345.67"),
        ("12345.67", "12345.67"),
        ("12 345,67", "12345.67"),
        ("1 234 567,8", "1234567.80"),
        ("1,234.56", "1234.56"),
        ("1.234,56", "1234.56"),
        ("1,234,567", "1234567.00"),
        ("100", "100.00"),
        ("0,5", "0.50"),
        ("-12,50", "-12.50"),
        ("12 345,67 лв.", "12345.67"),
    ],
)
def test_parse_money(raw, expected):
    assert parse_money(raw) == expected


@pytest.mark.parametrize("raw", ["", "лв.", "abc", ",", "."])
def test_parse_money_rejects_non_numbers(raw):
    assert parse_money(raw) is None


def test_parse_date():
    assert parse_date("05.03.2024") == ("2024-03-05", True)
    assert parse_date("5/3/2024") == ("2024-03-05", True)
    assert parse_date("31.02.2024") == ("2024-02-31", False)  # shaped like a date, not a date
    assert parse_date("2024/03/05") == (None, False)


def test_money_values_with_default_and_custom_patterns():
    p = parse_value(spec(type="money"), words("Сума:", "12", "345,67", "лв."))
    assert p is None or p.value  # "Сума:" has no digits, the number is found next
    p = parse_value(spec(type="money"), words("12", "345,67", "лв."))
    assert p.value == "12345.67"
    assert p.raw == "12 345,67"
    p = parse_value(spec(type="money"), words("100,00", "200,00"))
    assert p.value == "100.00"  # two adjacent amounts are not fused
    # CY21: thousands grouped by a comma or a dot are one amount (the BG adapter's parse_number)
    assert parse_value(spec(type="money"), words("89,014.41")).value == "89014.41"
    assert parse_value(spec(type="money"), words("1.234.567,89")).value == "1234567.89"
    p = parse_value(spec(type="money", pattern=r"\d+,\d\d(?= лв)"), words("1,00", "2,50", "лв."))
    assert p.value == "2.50"


def test_money_ocr_lookalikes_repaired_and_flagged():
    p = parse_value(spec(type="money"), words("1O5,5O", conf=0.95))
    assert p.value == "105.50"
    assert p.repaired
    assert p.factor < 1


def test_year_and_date_types():
    assert parse_value(spec(type="year"), words("през", "2024", "г.")).value == "2024"
    odd = parse_value(spec(type="year", pattern=r"\d{4}"), words("1850"))
    assert not odd.valid
    assert odd.factor < 1
    assert parse_value(spec(type="year"), words("2O24")).value == "2024"
    d = parse_value(spec(type="date"), words("15.03.2024", "г."))
    assert d.value == "2024-03-15"
    assert d.valid
    bad = parse_value(spec(type="date"), words("31.02.2024"))
    assert bad.value == "2024-02-31"
    assert not bad.valid


def test_egn_and_eik_validated_with_identifiers_module():
    ok = parse_value(spec(type="egn"), words(EGN))
    assert ok.value == EGN
    assert ok.valid
    assert ok.factor == 1
    assert ok.checks[0]["status"] == "passed"
    bad = parse_value(spec(type="egn"), words("8001010009"))
    assert not bad.valid
    assert bad.factor < 0.5
    assert bad.checks[0]["status"] == "failed"
    assert parse_value(spec(type="eik"), words(EIK)).valid
    assert not parse_value(spec(type="eik"), words("831605807")).valid


def test_id_repair_via_lookalikes_lowers_confidence():
    garbled = EGN[:1] + "O" + EGN[2:]  # a zero read as the letter O
    p = parse_value(spec(type="egn"), words(garbled))
    assert p.value == EGN
    assert p.valid
    assert p.repaired
    assert p.factor < 1
    assert p.checks[0]["status"] == "repaired"


def test_id_repair_never_accepts_a_value_that_fails_the_checksum():
    p = parse_value(spec(type="egn"), words("8001O10009"))
    assert not p.valid
    assert p.value != EGN


def test_iban_with_folded_cyrillic_and_misread_prefix():
    iban = make_iban(random.Random(5))
    grouped = [iban[i : i + 4] for i in range(0, 22, 4)]
    p = parse_value(spec(type="iban"), words(*grouped))
    assert p.value == iban
    assert p.valid
    assert p.factor == 1
    cyr = ["ВС" + grouped[0][2:], *grouped[1:]]  # Cyrillic В and С
    p = parse_value(spec(type="iban"), words(*cyr))
    assert p.value == iban
    assert p.repaired
    assert p.factor < 1
    broken = grouped.copy()
    broken[2] = "9999"
    assert not parse_value(spec(type="iban"), words(*broken)).valid


def test_checkbox():
    assert parse_value(spec(type="checkbox"), words("[X]", "Да", "[", "]", "Не")).value is True
    no = parse_value(spec(type="checkbox"), words("[", "]", "Да", "[X]", "Не"))
    assert no.value is False
    assert no.factor < 0.9
    assert parse_value(spec(type="checkbox"), words("|Х|", "Да", "|", "|", "Не")).value is True
    assert parse_value(spec(type="checkbox"), words("нищо")) is None


def test_text_strips_separators_and_collapses_spaces():
    p = parse_value(spec(), words(":", "Тест", "ЕООД", ";"))
    assert p.value == "Тест ЕООД"
    assert parse_value(spec(), words(":")) is None
    assert parse_value(spec(pattern=r"\d{3}"), words("код", "601")).value == "601"
    assert parse_value(spec(pattern=r"\d{3}"), words("код")) is None


def test_parse_value_of_nothing():
    assert parse_value(spec(), []) is None


# --------------------------------------------------------------------------- region logic


def test_gap_filter_stops_at_column_gap_but_first_word_may_be_far():
    ws = [word("a", 0.5, 0.1, 0.02), word("b", 0.53, 0.1, 0.02), word("c", 0.8, 0.1, 0.02)]
    assert [w.text for w in gap_filter(ws, 0.06)] == ["a", "b"]
    assert gap_filter([], 0.06) == []


def page_lines(*lines):
    return [group_lines([w for ln in lines for w in ln])][0]


def anchor_match(lines, text="Етикет", **kw):
    hit = find_anchor(spec(anchors=(text,), **kw), [lines])
    assert hit is not None
    return hit[1]


def test_region_right_of_takes_value_after_label_and_skips_colon():
    lines = page_lines(
        [
            word("Етикет", 0.1, 0.1, 0.1),
            word(":", 0.21, 0.1, 0.01),
            word("Стойност", 0.5, 0.1, 0.1),
        ],
        [word("Друго", 0.1, 0.2, 0.1)],
    )
    m = anchor_match(lines)
    got = region_words(spec(), lines, m)
    assert [w.text for w in got] == ["Стойност"]


def test_region_right_of_stops_at_next_column():
    lines = page_lines(
        [word("Етикет", 0.1, 0.1, 0.1), word("Една", 0.3, 0.1, 0.05), word("дума", 0.36, 0.1, 0.05),
         word("Съседна", 0.7, 0.1, 0.1)],
    )  # fmt: skip
    got = region_words(spec(), lines, anchor_match(lines))
    assert [w.text for w in got] == ["Една", "дума"]


def test_region_same_line_includes_words_on_both_sides_without_anchor():
    lines = page_lines(
        [
            word("Преди", 0.05, 0.1, 0.05),
            word("Етикет", 0.2, 0.1, 0.1),
            word("след", 0.5, 0.1, 0.05),
        ]
    )
    got = region_words(spec(region="same_line"), lines, anchor_match(lines))
    assert [w.text for w in got] == ["Преди", "след"]


def test_region_below_takes_first_line_below_aligned_with_label():
    lines = page_lines(
        [word("Етикет", 0.2, 0.10, 0.1)],
        [word("лявo", 0.05, 0.14, 0.05), word("Стойност", 0.2, 0.14, 0.1)],
        [word("Втора", 0.2, 0.18, 0.1)],
    )
    got = region_words(spec(region="below"), lines, anchor_match(lines))
    assert [w.text for w in got] == ["Стойност"]
    second = region_words(spec(region="below", row=2), lines, anchor_match(lines))
    assert [w.text for w in second] == ["Втора"]


def test_region_below_gives_up_when_nothing_is_close():
    lines = page_lines([word("Етикет", 0.2, 0.10, 0.1)], [word("Далече", 0.2, 0.60, 0.1)])
    assert region_words(spec(region="below"), lines, anchor_match(lines)) == []


def test_region_above_takes_the_line_over_the_label():
    lines = page_lines(
        [word("Банка", 0.1, 0.10, 0.1), word("Образец", 0.21, 0.10, 0.1), word("7", 0.8, 0.10)],
        [word("Етикет", 0.1, 0.14, 0.1)],
    )
    got = region_words(spec(region="above", row=1), lines, anchor_match(lines))
    assert [w.text for w in got] == ["Банка", "Образец"]
    assert region_words(spec(region="above", row=2), lines, anchor_match(lines)) == []


@pytest.mark.parametrize("seen", ["20%", "200", "2096"])
def test_a_percent_label_is_found_when_ocr_reads_the_sign_as_digits(seen):
    lines = page_lines(
        [word("ДДС", 0.1, 0.1, 0.05), word(seen, 0.16, 0.1), word("9,00", 0.25, 0.1)]
    )
    got = region_words(spec(), lines, anchor_match(lines, "ДДС 20%"))
    assert [w.text for w in got] == ["9,00"]


def test_letters_a_field_never_starts_with_are_read_as_the_ones_meant():
    device = spec(pattern=r"\bDT\d{6}\b", ocr=OcrHints(confusions=(("OT", "DT"),)))
    parsed = parse_value(device, words("OT123456"))
    assert parsed.value == "DT123456"
    assert parsed.checks == [{"name": "ocr_lookalike_repair", "status": "repaired"}]
    assert parse_value(device, words("KT123456")) is None


def test_region_table_cell_uses_header_column():
    lines = page_lines(
        [word("Сума", 0.6, 0.10, 0.1), word("Име", 0.1, 0.10, 0.1)],
        [word("Иван", 0.1, 0.14, 0.1), word("100,00", 0.62, 0.14, 0.08)],
        [word("Петър", 0.1, 0.18, 0.1), word("200,00", 0.62, 0.18, 0.08)],
    )
    m = anchor_match(lines, "Сума")
    assert [w.text for w in region_words(spec(region="table_cell"), lines, m)] == ["100,00"]
    row2 = region_words(spec(region="table_cell", row=2), lines, m)
    assert [w.text for w in row2] == ["200,00"]


def test_a_table_ends_at_its_totals():
    lines = page_lines(
        [word("Сума", 0.6, 0.10, 0.1)],
        [word("100,00", 0.62, 0.14, 0.08)],
        [word("Всичко", 0.1, 0.18, 0.1), word("100,00", 0.62, 0.18, 0.08)],
    )
    m = anchor_match(lines, "Сума")
    second = spec(region="table_cell", row=2)
    assert [w.text for w in region_words(second, lines, m)] == ["100,00"]
    ended = spec(region="table_cell", row=2, until=("Всичко",))
    assert region_words(ended, lines, m) == []


def test_a_label_that_is_another_fields_label_is_not_taken():
    template = parse_template(
        {
            **GOOD,
            "fields": {
                "tenant_eik": {"anchor": "ЕИК на наемателя", "type": "eik"},
                "landlord_eik": {"anchor": "ЕИК на наемодателя", "type": "eik"},
            },
            "checks": [],
        }
    )
    page = PageWords(0, words("ЕИК", "на", "наемателя", EIK, step=0.12), "text_layer")
    found = extract(template, [page]).fields
    assert {k: f.value for k, f in found.items()} == {"tenant_eik": EIK}


def test_find_anchor_occurrence_and_alternatives():
    lines = page_lines(
        [word("ЕИК", 0.1, 0.1, 0.05), word("111", 0.3, 0.1)],
        [word("ЕИК", 0.1, 0.3, 0.05), word("222", 0.3, 0.3)],
    )
    one = find_anchor(spec(anchors=("ЕИК",)), [lines])[1]
    two = find_anchor(spec(anchors=("ЕИК",), occurrence=2), [lines])[1]
    assert one.line == 0
    assert two.line == 1
    assert find_anchor(spec(anchors=("ЕИК",), occurrence=3), [lines]) is None
    alt = find_anchor(spec(anchors=("Липсва", "ЕИК")), [lines])
    assert alt is not None
    assert alt[1].line == 0
    assert find_anchor(spec(anchors=("Нищо",)), [lines]) is None


# --------------------------------------------------------------------------- orchestration


def tpl():
    return parse_template(GOOD)


def test_extract_end_to_end_on_word_model():
    ws = [
        word("Сума", 0.1, 0.10, 0.04), word("А", 0.15, 0.10, 0.01), word("10,50", 0.5, 0.10, 0.05),
        word("Сума", 0.1, 0.30, 0.04), word("Б", 0.15, 0.30, 0.01),
        word("9,50", 0.1, 0.34, 0.04),
        word("Дата", 0.1, 0.50, 0.04), word("01.02.2024", 0.3, 0.50, 0.1),
    ]  # fmt: skip
    res = extract(tpl(), [PageWords(0, ws)])
    assert res.fields["a"].value == "10.50"
    assert res.fields["b"].value == "9.50"
    assert res.fields["c"].value == "2024-02-01"
    assert res.missing == []
    assert res.fields["a"].bbox
    assert res.fields["a"].page == 0


def test_missing_fields_are_listed_and_required_ones_flagged():
    res = extract(
        tpl(), [PageWords(0, [word("Дата", 0.1, 0.5, 0.04), word("01.02.2024", 0.3, 0.5)])]
    )
    assert res.missing == ["a", "b"]
    assert res.missing_required == ["a"]


def test_confidence_is_min_word_confidence_times_validation_factor():
    t = parse_template(
        {
            **GOOD,
            "fields": {"egn": {"anchor": "ЕГН", "type": "egn", "region": "right_of"}},
            "checks": [],
        }
    )
    good = [word("ЕГН", 0.1, 0.1, 0.05), word(EGN, 0.3, 0.1, conf=0.93)]
    assert extract(t, [PageWords(0, good)]).fields["egn"].confidence == 0.93
    bad = [word("ЕГН", 0.1, 0.1, 0.05), word("8001010009", 0.3, 0.1, conf=0.97)]
    assert extract(t, [PageWords(0, bad)]).fields["egn"].confidence < 0.4


def _reread_recording(calls: list, page, bbox, hints: OcrHints):
    calls.append(bbox)
    y = bbox[1] + 0.001
    return [word(EGN, 0.3, y, conf=0.9)] if y < 0.2 else [word("18,50", 0.3, y, conf=0.9)]


def test_reread_fixes_an_invalid_id_and_flags_disagreeing_amounts():
    t = parse_template(
        {
            **GOOD,
            "fields": {
                "egn": {"anchor": "ЕГН", "type": "egn", "ocr": {"psm": 7}},
                "m": {"anchor": "Сума", "type": "money", "ocr": {"psm": 7}},
            },
            "checks": [],
        }
    )
    ws = [word("ЕГН", 0.1, 0.1, 0.05), word("8001010009", 0.3, 0.1, conf=0.5),
          word("Сума", 0.1, 0.3, 0.05), word("10,50", 0.3, 0.3, conf=0.6)]  # fmt: skip
    calls: list = []

    res = extract(t, [PageWords(0, ws)], reread=partial(_reread_recording, calls))
    assert res.fields["egn"].value == EGN
    assert res.fields["egn"].confidence <= 0.85
    assert any(c["name"] == "reread" for c in res.fields["egn"].checks)
    assert res.fields["m"].value == "10.50"  # the original read is kept...
    assert res.fields["m"].checks[-1]["status"] == "disagrees"  # ...but flagged
    assert res.fields["m"].confidence < 0.5
    assert len(calls) == 2


def _field(key, typ, conf=0.99, checks=()):
    return FieldResult(key, typ, "x", "x", conf, 0, None, list(checks))


def test_cap_unverified_on_ocr_path_only():
    fields = {
        "name": _field("name", "text"),
        "m_free": _field("m_free", "money"),
        "m_checked": _field("m_checked", "money"),
        "egn_ok": _field("egn_ok", "egn", checks=[{"name": "checksum", "status": "passed"}]),
        "egn_repaired": _field("egn_repaired", "egn", checks=[{"name": "checksum", "status": "x"}]),
    }
    cap_unverified(fields, {"m_checked"}, ocr_path=False)
    assert all(f.confidence == 0.99 for f in fields.values())
    cap_unverified(fields, {"m_checked"}, ocr_path=True)
    assert fields["name"].confidence == VERIFIED_CAP
    assert fields["m_free"].confidence == VERIFIED_CAP
    assert fields["egn_repaired"].confidence == VERIFIED_CAP
    assert fields["m_checked"].confidence == 0.99
    assert fields["egn_ok"].confidence == 0.99


# --------------------------------------------------------------------------- grid (образец № 3)


def _grid_page():
    """A row label x column header table: two headers, two rows, and a footnote that repeats 301."""
    header = [
        word("Доходи", 0.45, 0.30, w=0.05),
        word("301", 0.46, 0.33, w=0.02),
        word("306", 0.70, 0.33, w=0.02),
        word("и", 0.725, 0.33, w=0.01),
        word("307", 0.74, 0.33, w=0.02),
    ]
    row1 = [
        word("Размер", 0.1, 0.40, w=0.05),
        word("на", 0.16, 0.40, w=0.02),
        word("дохода", 0.19, 0.40, w=0.05),
        word("1", 0.455, 0.40, w=0.01),
        word("200,00", 0.47, 0.40, w=0.04),
    ]
    row2 = [word("Данък", 0.1, 0.45, w=0.05), word("120,00", 0.72, 0.45, w=0.04)]
    footnote = [word("301", 0.1, 0.60, w=0.02), word("Доходи", 0.13, 0.60, w=0.05)]
    return group_lines(header + row1 + row2 + footnote)


def test_grid_takes_the_words_under_the_column_header_on_the_row_line():
    lines = _grid_page()
    income = spec(
        anchors=("Размер на дохода",), region="grid", column=("301",), max_gap=0.05, type="money"
    )
    hit = find_anchor(income, [lines])
    assert hit is not None
    got = region_words(income, lines, hit[1])
    assert [w.text for w in got] == ["1", "200,00"]
    assert parse_value(income, got).value == "1200.00"


def test_grid_cell_that_is_empty_gives_nothing_and_a_later_header_is_ignored():
    lines = _grid_page()
    tax_301 = spec(anchors=("Данък",), region="grid", column=("301",), max_gap=0.05, type="money")
    hit = find_anchor(tax_301, [lines])
    assert region_words(tax_301, lines, hit[1]) == []
    tax_306 = spec(
        anchors=("Данък",), region="grid", column=("306 и 307",), max_gap=0.05, type="money"
    )
    assert [w.text for w in region_words(tax_306, lines, hit[1])] == ["120,00"]
    # no header above the row: nothing
    missing = spec(anchors=("Данък",), region="grid", column=("401",), max_gap=0.05, type="money")
    assert region_words(missing, lines, hit[1]) == []


# --------------------------------------------------------------------------- Q11a: degraded photos

PID_LABEL = "ЕГН/ЛН/ЛНЧ/Сл. № от регистъра на НАП"


def _pid_template():
    return parse_template(
        {
            **GOOD,
            "fields": {"pid": {"anchor": PID_LABEL, "type": "egn", "region": "right_of"}},
            "checks": [],
        }
    )


def _pid_line(value: str) -> list:
    # № read as "Ме" and "ЛНЧ" as "НЧ": three edits, one over the budget of a long label
    tokens = ["ЕГН/ЛН/НЧ/Сл.", "Ме", "от", "регистъра", "на", "НАП:"]
    return [word(t, 0.05 + 0.09 * i, 0.2, 0.08) for i, t in enumerate(tokens)] + [
        word(value, 0.7, 0.2, 0.15, conf=0.92)
    ]


def test_long_identifier_label_takes_one_more_edit_when_the_checksum_passes():
    lines = [_pid_line(EGN)]
    assert find_anchor(_pid_template().fields["pid"], [group_lines(lines[0])]) is None
    res = extract(_pid_template(), [PageWords(0, lines[0])])
    f = res.fields["pid"]
    assert f.value == EGN
    assert {"name": "anchor", "status": "relaxed"} in f.checks
    assert f.confidence < 0.9  # found under a label that far off: never high confidence


def test_relaxed_label_is_ignored_when_the_value_fails_its_checksum():
    res = extract(_pid_template(), [PageWords(0, _pid_line("8001010009"))])
    assert "pid" not in res.fields
    assert res.missing == ["pid"]


def test_relaxed_matching_never_applies_to_short_labels_or_other_types():
    assert anchor_slack("ЕГН") == 0
    assert anchor_slack(PID_LABEL) == 2
    money = parse_template(
        {**GOOD, "fields": {"m": {"anchor": PID_LABEL, "type": "money"}}, "checks": []}
    )
    ws = [*_pid_line("x")[:-1], word("10,50", 0.7, 0.2, 0.1)]
    assert "m" not in extract(money, [PageWords(0, ws)]).fields


BOX_LABEL = "Работодател по основно трудово правоотношение"


def _box_template():
    return parse_template(
        {
            **GOOD,
            "fields": {"main": {"anchor": BOX_LABEL, "type": "checkbox", "region": "same_line"}},
            "checks": [],
        }
    )


def _box_line(box: str) -> list:
    tokens = [box, *BOX_LABEL.split()]
    return [word(t, 0.05 + 0.1 * i, 0.3, 0.08, conf=0.95) for i, t in enumerate(tokens)]


def _box_reader(calls: list, answer, page, label):
    calls.append(label)
    if answer == "fail":
        raise AssertionError("not needed")
    return answer


def test_an_empty_box_that_ocr_reads_as_1_is_read_from_the_pixels():
    calls: list = []
    read_box = partial(_box_reader, calls, False)
    res = extract(_box_template(), [PageWords(0, _box_line("1"))], read_box=read_box)
    f = res.fields["main"]
    assert f.value is False
    assert f.raw == "[ ]"
    assert {"name": "box_pixels", "status": "read"} in f.checks
    assert f.confidence < 0.9
    assert len(calls) == 1
    assert calls[0][0] == pytest.approx(0.15)


def test_box_pixels_are_not_consulted_when_the_text_shows_the_box():
    read_box = partial(_box_reader, [], "fail")
    res = extract(_box_template(), [PageWords(0, _box_line("[X]"))], read_box=read_box)
    assert res.fields["main"].value is True


def test_a_box_the_pixels_cannot_decide_stays_missing():
    read_box = partial(_box_reader, [], None)
    res = extract(_box_template(), [PageWords(0, _box_line("1"))], read_box=read_box)
    assert res.missing == ["main"]
    assert "main" in extract(_box_template(), [PageWords(0, _box_line("1"))]).missing

"""Documents of a person's yearly return: the certificates of образци № 1, № 3 and № 3а."""

from __future__ import annotations

import random
from datetime import date
from decimal import Decimal
from typing import Any

from .core import (
    Builder,
    Sheet,
    amount_text,
    date_text,
    make_amount,
    make_company,
    make_egn,
    make_eik,
    make_lnch,
    make_person,
    tick_box,
    to_cents,
)

# Wording of the official certificate (образец № 1 по чл. 45, ал. 1 ЗДДФЛ, order ЗМФ-1099,
# ДВ 109/2025). Templates anchor on these texts, so they are kept in one place. Rows are the
# certificate's row numbers.
SB451_EMPLOYER_BOX = (
    "ДАННИ ЗА РАБОТОДАТЕЛЯ (посочват се данните на работодателя, който издава служебната бележка)"
)


SB451_EIK = "ЕИК/Служебен № от регистъра на НАП"


SB451_NAME = "НАИМЕНОВАНИЕ/ИМЕ"


SB451_MAIN = "Работодател по основно трудово правоотношение към 31 декември на данъчната година"


SB451_PERSON = "Собствено име, презиме и фамилно име"


SB451_PID = "ЕГН/ЛН/ЛНЧ/Сл. № от регистъра на НАП"


SB451_PAYER = "Данни за работодателя – изплатил дохода"


SB451_CONTRIB = "Задължителни осигурителни вноски за сметка на физическото лице"


SB451_COLUMNS = (
    ("5", "Облагаем доход", "taxable_income"),
    ("6", "Удържани по реда на КСО и ЗЗО", "contributions_withheld"),
    ("9", "Авансов данък по чл. 42 от ЗДДФЛ", "advance_tax"),
)


SB451_ROWS = (
    ("2", "Годишна данъчна основа за доходите с код 101", "_row2"),
    ("6", "Годишна данъчна основа по чл. 49, ал. 1 от ЗДДФЛ (ред 2 + ред 5)", "annual_tax_base"),
    ("13", "Данъчно облекчение за деца по чл. 22в от ЗДДФЛ", "_row13"),
    ("15", "Годишна данъчна основа по чл. 49, ал. 1 от ЗДДФЛ след намаленията", "_row15"),
    ("16", "Дължим годишен данък, определен по реда на чл. 49 от ЗДДФЛ", "_row16"),
    ("17", "Разлика между ред 16 и сбора от сумите в колона 9", "_row17"),
    ("18", "Сума по ред 17, удържана от лицето до 31 януари", "_row18"),
    ("19", "Сума по ред 17, възстановена на лицето до 31 януари", "_row19"),
    ("20", "Общ размер на удържания данък за доходите от трудови правоотношения", "tax_total"),
)


def reconciliation(base: Decimal, advance: Decimal, children: Decimal) -> dict[str, Any]:
    """Rows 2 and 13 to 20 of a main employer's certificate; row 17 is cut to whole units."""
    after = base - children
    due = to_cents(after * Decimal("0.10"))
    diff = due - advance
    whole = Decimal(int(abs(diff)))
    withheld, refunded = (whole, Decimal(0)) if diff > 0 else (Decimal(0), whole)
    return {
        "annual_tax_base": base,
        "tax_total": advance + withheld - refunded,
        "_row2": base,
        "_row13": children,
        "_row15": after,
        "_row16": due,
        "_row17": whole if diff > 0 else -whole,
        "_row18": withheld,
        "_row19": refunded,
    }


def sb_45_1_values(rng: random.Random) -> dict[str, Any]:
    name, female = make_person(rng)
    income = make_amount(rng, 12_000, 78_000)
    contrib = to_cents(income * Decimal("0.1378"))
    base = income - contrib
    main = rng.random() < 0.7
    foreigner = rng.random() < 0.2
    advance = to_cents(base * Decimal("0.10")) - Decimal(rng.randint(0, 40))
    values: dict[str, Any] = {
        "employer_name": make_company(rng),
        "employer_eik": make_eik(rng),
        "main_employer": main,
        "employee_name": name,
        "employee_egn": make_lnch(rng) if foreigner else make_egn(rng, female=female),
        "tax_year": str(rng.randint(2022, 2025)),
        "taxable_income": income,
        "contributions_withheld": contrib,
        "advance_tax": advance,
    }
    if main:
        values.update(reconciliation(base, advance, Decimal(rng.choice((0, 0, 6000)))))
    else:
        # rows 2, 5, 6, 10, 12 and 15 to 19 stay empty (instruction 4 of the form)
        values["tax_total"] = advance
    return values


def _sb_45_1_title(s: Sheet, y: float, year: str) -> None:
    s.text(105, y, "СЛУЖЕБНА БЕЛЕЖКА", 15, True, "c")
    title = f"за облагаеми доходи от трудови правоотношения, изплатени през {year} г."
    s.text(105, y + 7, title, 10, False, "c")
    s.text(105, y + 13, "(по чл. 45, ал. 1 от ЗДДФЛ)", 10, False, "c")


def draw_sb_45_1_label_value(v: dict[str, Any]) -> Sheet:
    """Labels left, values right; the income table printed one column per line. Starts 26 mm
    from the top: page detection on shaded photos needs a clear top margin."""
    s = Sheet()
    s.text(20, 26, "ДАННИ ЗА РАБОТОДАТЕЛЯ", 10, True)
    s.text(20, 33, SB451_EIK + ":", 9.5)
    s.text(125, 33, v["employer_eik"])
    s.text(20, 40, SB451_NAME + ":", 9.5)
    s.text(125, 40, v["employer_name"])
    s.text(20, 48, f"{tick_box(v['main_employer'])} {SB451_MAIN}", 9.5)
    _sb_45_1_title(s, 62, v["tax_year"])
    s.text(20, 88, "Настоящата служебна бележка се издава на:", 9.5)
    s.text(20, 96, SB451_PERSON + ":", 9.5)
    s.text(125, 96, v["employee_name"])
    s.text(20, 104, SB451_PID + ":", 9.5)
    s.text(125, 104, v["employee_egn"])
    year = v["tax_year"]
    s.text(20, 114, f"в уверение на това, че през {year} година е придобил/а облагаеми доходи", 9.5)
    s.text(20, 120, "от трудови правоотношения, както следва:", 9.5)
    s.text(20, 130, "Ред 1.1, код 101", 10, True)
    y = 138.0
    for _, label, key in SB451_COLUMNS:
        s.text(20, y, label + ":", 9.5)
        s.text(150, y, amount_text(v, key))
        y += 7
    y += 5
    for row, label, key in SB451_ROWS:
        s.text(20, y, f"{row}. {label}", 9)
        s.text(160, y, amount_text(v, key), 9.5)
        y += 7
    s.text(20, y + 8, f"Дата на предоставяне: 15.01.{int(v['tax_year']) + 1} г.", 9)
    s.text(120, y + 8, "Подпис на представляващия", 9)
    return s


def draw_sb_45_1_stacked_table(v: dict[str, Any]) -> Sheet:
    """Captions above values in the header; the amounts as a two-column table."""
    s = Sheet()
    s.text(20, 24, SB451_EMPLOYER_BOX, 8.5, True)
    s.text(20, 32, SB451_EIK, 8.5)
    s.text(20, 38, v["employer_eik"], 11)
    s.text(20, 46, SB451_NAME, 8.5)
    s.text(20, 52, v["employer_name"], 11)
    s.text(20, 60, f"{tick_box(v['main_employer'])} {SB451_MAIN}", 9)
    _sb_45_1_title(s, 72, v["tax_year"])
    s.text(20, 96, SB451_PERSON, 8.5)
    s.text(20, 102, v["employee_name"], 11)
    s.text(20, 110, SB451_PID, 8.5)
    s.text(20, 116, v["employee_egn"], 11)
    s.text(20, 128, f"{SB451_PAYER}: ред 1.1, код 101", 10, True)
    s.text(20, 136, "Колона/ред", 9, True)
    s.text(45, 136, "Показател", 9, True)
    s.text(190, 136, "Сума", 9, True, "r")
    s.hline(20, 190, 138.5)
    y = 145.0
    for col, label, key in SB451_COLUMNS:
        if col == "6":
            s.text(45, y, SB451_CONTRIB + ":", 8.5, True)
            y += 6
        s.text(20, y, col, 9)
        s.text(45, y, label, 9)
        s.text(190, y, amount_text(v, key), 9, False, "r")
        s.hline(20, 190, y + 2.5)
        y += 7.5
    for row, label, key in SB451_ROWS:
        s.text(20, y, f"ред {row}", 9)
        s.text(45, y, label, 9)
        s.text(190, y, amount_text(v, key), 9, False, "r")
        s.hline(20, 190, y + 2.5)
        y += 7.5
    s.text(20, y + 10, f"Дата на предоставяне: 20.01.{int(v['tax_year']) + 1} г.", 9)
    s.text(130, y + 10, "Подпис на представляващия", 9)
    return s


# Payer box of образци № 3 and № 3а (order ЗМФ-996, ДВ 94/2019): the same three lines on both forms.
PAYER_NAME = "НАИМЕНОВАНИЕ/ИМЕ НА ПРЕДПРИЯТИЕТО ИЛИ НА САМООСИГУРЯВАЩОТО СЕ ЛИЦЕ"


PAYER_EIK = "ЕИК/Служебен № от регистъра на НАП"


PAYER_TD = "Териториална дирекция на НАП по регистрация"


_TD = ("София", "Пловдив", "Варна", "Бургас", "Велико Търново")


# Certificate under чл. 45, ал. 5 (образец № 3): the four column headers (two lines each) and rows
# 1 to 4. Templates anchor on these texts. A column's field suffix is the key part after
# "income_".
SB455_COLUMNS = (
    ("301", "301"),
    ("от 302 до 305", "302_305"),
    ("306 и 307", "306_307"),
    ("от 401 до 403", "401_403"),
)


SB455_ROWS = (
    ("1", ("Размер на изплатения доход",), "income"),
    (
        "2",
        ("Удържани задължителни осигурителни", "вноски за сметка на лицето по КСО и ЗЗО"),
        "contributions",
    ),
    ("3", ("Авансово удържан данък по чл. 43 от ЗДДФЛ",), "tax"),
    ("4", ("Авансово удържан данък по чл. 44 от ЗДДФЛ",), "tax"),
)


SB455_X = (97.0, 125.0, 153.0, 181.0)  # column centres in mm


def _payer(rng: random.Random) -> dict[str, Any]:
    name, female = make_person(rng)
    return {
        "payer_name": make_company(rng),
        "payer_eik": make_eik(rng),
        "recipient_name": name,
        "recipient_egn": make_lnch(rng) if rng.random() < 0.15 else make_egn(rng, female=female),
    }


def _sb_45_5_values(rng: random.Random) -> dict[str, Any]:
    """One to three filled columns; business columns carry contributions (row 2) and tax under чл.
    43 (row 3), the rent column only the tax under чл. 44 (row 4)."""
    values = _payer(rng)
    values["tax_year"] = str(rng.randint(2022, 2025))
    values["_td"] = rng.choice(_TD)
    picked = rng.sample(range(4), rng.randint(1, 3))
    for i in sorted(picked):
        suffix = SB455_COLUMNS[i][1]
        gross = make_amount(rng, 800, 40_000)
        if suffix == "401_403":
            values[f"income_{suffix}"] = gross
            values[f"tax_{suffix}"] = to_cents(gross * Decimal("0.90") * Decimal("0.10"))
            continue
        rate = {"301": Decimal("0.60"), "302_305": Decimal("0.40"), "306_307": Decimal("0.25")}[
            suffix
        ]
        taxable = gross - to_cents(gross * rate)
        contrib = to_cents(taxable * Decimal("0.1378")) if rng.random() < 0.7 else Decimal("0.00")
        values[f"income_{suffix}"] = gross
        values[f"contributions_{suffix}"] = contrib
        values[f"tax_{suffix}"] = to_cents((taxable - contrib) * Decimal("0.10"))
    return values


def _payer_box(s: Sheet, v: dict[str, Any], y: float) -> float:
    """The payer box: the name under its caption (the caption fills the width), then EIK and the NRA
    office."""
    s.text(20, y, PAYER_NAME, 8)
    s.text(20, y + 5.5, v["payer_name"], 10)
    s.text(20, y + 12, PAYER_EIK + ":", 8.5)
    s.text(112, y + 12, v["payer_eik"], 10)
    s.text(20, y + 18, PAYER_TD + ":", 8.5)
    s.text(112, y + 18, v["_td"], 10)
    return y + 18


def _sb_45_5_cell(v: dict[str, Any], row: str, suffix: str) -> str:
    rent = suffix == "401_403"
    if (row == "4") != rent and row in ("3", "4"):
        return ""
    if row == "2" and rent:
        return ""
    key = {"1": "income", "2": "contributions", "3": "tax", "4": "tax"}[row] + "_" + suffix
    return amount_text(v, key)


def _draw_sb_45_5(v: dict[str, Any]) -> Sheet:
    """образец № 3: payer box, title, person, then the 4 x 4 table (rows 1 to 4, one column per code
    group)."""
    s = Sheet()
    _payer_box(s, v, 22)
    s.text(105, 56, "СЛУЖЕБНА БЕЛЕЖКА", 15, True, "c")
    s.text(
        105, 63, "за доходи от друга стопанска дейност и/или от наем или от друго", 10, False, "c"
    )
    s.text(105, 69, "възмездно предоставяне за ползване на права или имущество", 10, False, "c")
    s.text(105, 75, "(по чл. 45, ал. 5 от ЗДДФЛ)", 10, False, "c")
    s.text(20, 88, "Настоящата служебна бележка се издава на:", 9.5)
    s.text(20, 96, "Собствено име, презиме и фамилно име:", 9.5)
    s.text(112, 96, v["recipient_name"])
    s.text(20, 104, "ЕГН/ЛНЧ/Сл. № от регистъра на НАП:", 9.5)
    s.text(112, 104, v["recipient_egn"])
    s.text(
        20,
        114,
        f"в уверение на това, че през {v['tax_year']} година е придобил/а облагаем доход,",
        9.5,
    )
    s.text(20, 120, "както следва:", 9.5)
    s.hline(15, 195, 126)
    s.text(16, 132, "№", 8, True)
    s.text(22, 132, "Вид на дохода", 8, True)
    for (label, _), x in zip(SB455_COLUMNS, SB455_X, strict=True):
        s.text(x, 132, "Доходи с код", 8, True, "c")
        s.text(x, 137, label, 8, True, "c")
    s.hline(15, 195, 140)
    y = 147.0
    for row, lines, _ in SB455_ROWS:
        s.text(16, y, row, 8.5)
        for k, text in enumerate(lines):
            s.text(22, y + 5 * k, text, 8)
        for (_, suffix), x in zip(SB455_COLUMNS, SB455_X, strict=True):
            s.text(x, y, _sb_45_5_cell(v, row, suffix), 8.5, False, "c")
        y += 5 * len(lines) + 4
        s.hline(15, 195, y - 3)
    s.text(
        20,
        y + 6,
        "Забележки: 1. Служебната бележка се издава при поискване от лицето, в 14-дневен срок.",
        7.5,
    )
    s.text(
        20,
        y + 11,
        "3. На ред 1 се посочва брутният размер на изплатения доход от съответния код.",
        7.5,
    )
    s.text(20, y + 22, f"Дата на предоставяне: 20.01.{int(v['tax_year']) + 1} г.", 9)
    s.text(120, y + 22, "Подпис на представляващия", 9)
    return s


# Сметка за изплатени суми (образец № 3а): rows 1 to 9 (row 6 with 6.1 to 6.3). The first text is
# the row label on the value's line, the second (optional) the explanation printed under it.
SMETKA_ROWS = (
    ("1", "Сума по тази сметка", "", "gross_amount"),
    (
        "2",
        "Нормативно признати разходи за дейността",
        "(10%, 25%, 40% или 60% от ред 1)",
        "statutory_expenses",
    ),
    ("3", "Облагаем доход по тази сметка", "(ред 1 – ред 2)", "taxable_income"),
    ("4", "Облагаема част от сумата на ред 3", "(попълва се от физическото лице)", "taxable_part"),
    (
        "5",
        "Осигурителен доход от сумата по тази сметка",
        "(попълва се от физическото лице)",
        "insurable_income",
    ),
    (
        "6",
        "Задължителни осигурителни вноски върху осигурителния доход",
        "от ред 5 за сметка на осигуреното лице",
        "contributions_withheld",
    ),
    ("7", "Сума, подлежаща на авансово облагане", "(ред 4 – ред 6)", "advance_base"),
    ("8", "Удържан авансов данък", "(ред 7 х 10%)", "tax_withheld"),
    ("9", "Сума за получаване", "(ред 1 – ред 6 – ред 8)", "net_amount"),
)


_QUARTERS = ("І-во тр.", "ІІ-ро тр.", "ІІІ-то тр.", "ІV-то тр.")


def _smetka_values(rng: random.Random) -> dict[str, Any]:
    """One payment: the rate of row 2 is 10% (rent: rows 5 and 6 empty) or 25, 40, 60% (business); a
    payment in the fourth quarter has no tax unless the person asked (here: half of them)."""
    values = _payer(rng)
    year = rng.randint(2022, 2025)
    quarter = rng.randint(1, 4)
    pct = rng.choice((10, 25, 40, 60))
    gross = make_amount(rng, 300, 9_000)
    expenses = to_cents(gross * pct / 100)
    taxable = gross - expenses
    contrib = Decimal("0.00") if pct == 10 else to_cents(taxable * Decimal("0.1378"))
    base = taxable - contrib
    tax = (
        Decimal("0.00") if quarter == 4 and rng.random() < 0.5 else to_cents(base * Decimal("0.10"))
    )
    values.update(
        {
            "contract_number": f"{rng.randint(1, 250)}/{year}",
            "contract_date": date(year, rng.randint(1, 12), rng.randint(1, 28)),
            "_td": rng.choice(_TD),
            "_quarter": quarter,
            "gross_amount": gross,
            "statutory_expenses": expenses,
            "taxable_income": taxable,
            "taxable_part": taxable,
            "advance_base": base,
            "tax_withheld": tax,
            "net_amount": gross - contrib - tax,
        }
    )
    if pct != 10:  # note 2 of the form: rows 5 and 6 are not filled for rent
        values["insurable_income"] = taxable
        values["contributions_withheld"] = contrib
    return values


def _draw_smetka(v: dict[str, Any]) -> Sheet:
    """образец № 3а: payer box, title, the self-insured note, person, contract, quarter boxes, rows
    1 to 9."""
    s = Sheet()
    _payer_box(s, v, 20)
    s.text(105, 50, "СМЕТКА ЗА ИЗПЛАТЕНИ СУМИ", 15, True, "c")
    s.text(105, 56, "по чл. 45, ал. 4 от ЗДДФЛ", 10, False, "c")
    s.text(
        20,
        63,
        "Този образец не се попълва, когато получателят на дохода е самоосигуряващо се лице",
        7.5,
    )
    s.text(
        20,
        67,
        "и е декларирало това обстоятелство с писмена декларация пред платеца на дохода",
        7.5,
    )
    s.text(20, 75, "Настоящата сметка се издава на:", 9)
    s.text(20, 82, "Собствено име, презиме и фамилно име:", 9)
    s.text(112, 82, v["recipient_name"])
    s.text(20, 89, "ЕГН/ЛН/ЛНЧ/Сл. № от регистъра на НАП:", 9)
    s.text(112, 89, v["recipient_egn"])
    s.text(20, 96, "Съгласно договор №", 9)
    s.text(112, 96, v["contract_number"])
    d: date = v["contract_date"]
    s.text(20, 103, "Дата на договора:", 9)
    s.text(112, 103, date_text(d))
    boxes = "   ".join(f"{tick_box(i + 1 == v['_quarter'])} {q}" for i, q in enumerate(_QUARTERS))
    s.text(20, 110, "през периода: " + boxes, 9)
    s.text(
        20,
        115,
        "(отбележете тримесечието, през което е изплатена сумата по тази сметка) е изплатена:",
        7.5,
    )
    s.hline(15, 195, 119)
    y = 126.0
    for row, label, note, key in SMETKA_ROWS:
        s.text(16, y, row, 9)
        s.text(24, y, label, 9)
        s.text(192, y, amount_text(v, key), 9.5, False, "r")
        if note:
            s.text(24, y + 4.5, note, 7.5)
        y += 11 if note else 8
        if row == "5":
            s.text(24, y, "ДОПЪЛНИТЕЛНИ ДАННИ, КОИТО СЕ ПОПЪЛВАТ ОТ ФИЗИЧЕСКОТО ЛИЦЕ", 7.5, True)
            s.text(
                24,
                y + 4.5,
                "Лице с намалена работоспособност: [ ] да  [X] не     Пенсионер съм: [ ] да",
                7.5,
            )
            y += 12
    s.text(20, y + 8, f"Дата на предоставяне: {d.day:02d}.{d.month:02d}.{d.year} г.", 9)
    s.text(120, y + 8, "Подпис на представляващия", 9)
    return s


BUILDERS: dict[tuple[str, str], Builder] = {
    ("sb_45_1", "label_value"): (sb_45_1_values, draw_sb_45_1_label_value),
    ("sb_45_1", "stacked_table"): (sb_45_1_values, draw_sb_45_1_stacked_table),
    ("sb_45_5", "standard"): (_sb_45_5_values, _draw_sb_45_5),
    ("smetka_izplateni_sumi", "standard"): (_smetka_values, _draw_smetka),
}

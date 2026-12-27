"""Employment papers: the contract, its amendment, the termination order, the sick note
and the decision of a medical board.
Clauses are numbered and the value stands in the clause, as such papers print it. The medical papers
carry a dummy medical block, so the tests can prove that nothing of it is read or kept."""

from __future__ import annotations

import random
from collections.abc import Iterable
from datetime import timedelta
from typing import Any

from .core import (
    A5,
    Builder,
    Sheet,
    date_text,
    fmt_money,
    make_amount,
    make_company,
    make_egn,
    make_eik,
    make_person,
    tick_box,
)
from .trade import make_date

_POSITIONS = (
    ("Счетоводител", "33133001"),
    ("Продавач-консултант", "52232001"),
    ("Склададжия", "43212001"),
    ("Софтуерен разработчик", "25126003"),
)
# printed where a real sick note has the diagnosis; tests look for these words everywhere
DUMMY_DIAGNOSIS = "ДИАГНОЗА-ОБРАЗЕЦ Несъществуваща болест"
DUMMY_ICD = "Z00.0"


def person_values(rng: random.Random) -> dict[str, str]:
    name, female = make_person(rng)
    return {"person_name": name, "person_id": make_egn(rng, female=female)}


def clauses(s: Sheet, y: float, lines: Iterable[str], step: float = 8.0) -> float:
    """Running lines of a contract; returns the y of the next one."""
    for line in lines:
        s.text(22, y, line, 10)
        y += step
    return y


def signatures(s: Sheet, y: float, left: str, right: str) -> None:
    s.text(24, y, f"{left}: ................", 9)
    s.text(120, y, f"{right}: ................", 9)


def _contract_values(rng: random.Random) -> dict[str, Any]:
    signed = make_date(rng)
    position, code = rng.choice(_POSITIONS)
    start = signed + timedelta(days=rng.randint(0, 14))
    values: dict[str, Any] = {
        "doc_number": str(rng.randint(1, 900)),
        "doc_date": signed,
        "employer_name": make_company(rng),
        "employer_eik": make_eik(rng),
        **person_values(rng),
        "position": position,
        "job_code": code,
        "start_date": start,
        "base_salary": make_amount(rng, 650, 6_000),
        "currency": "EUR",
        "hours": rng.choice(("8", "8", "4", "6")),
        "leave_days": str(rng.randint(20, 30)),
    }
    if rng.random() < 0.6:
        values["probation_to"] = start + timedelta(days=180)
    return values


def _draw_contract(v: dict[str, Any]) -> Sheet:
    s = Sheet()
    s.text(
        105, 22, f"ТРУДОВ ДОГОВОР № {v['doc_number']} / {date_text(v['doc_date'])}", 14, True, "c"
    )
    s.text(105, 29, "на основание чл. 67 от Кодекса на труда", 9, False, "c")
    lines = [
        f"1. Работодател: {v['employer_name']}",
        f"ЕИК на работодателя: {v['employer_eik']}",
        f"2. Работник или служител: {v['person_name']}",
        f"ЕГН: {v['person_id']}",
        f"3. Длъжност: {v['position']}",
        f"Код по НКПД: {v['job_code']}",
        f"4. Основно месечно трудово възнаграждение: {fmt_money(v['base_salary'])} EUR",
        f"5. Продължителност на работния ден: {v['hours']} часа",
        f"6. Платен годишен отпуск: {v['leave_days']} работни дни",
        f"7. Дата на постъпване на работа: {date_text(v['start_date'])}",
    ]
    if "probation_to" in v:
        lines.append(f"8. Срок за изпитване до: {date_text(v['probation_to'])}")
    y = clauses(s, 42, lines)
    signatures(s, y + 14, "За работодателя", "Служител")
    return s


def _amendment_values(rng: random.Random) -> dict[str, Any]:
    signed = make_date(rng)
    return {
        "doc_number": str(rng.randint(1, 300)),
        "doc_date": signed,
        "contract_ref": str(rng.randint(1, 900)),
        "contract_date": signed - timedelta(days=rng.randint(60, 900)),
        "employer_name": make_company(rng),
        **person_values(rng),
        "effective_on": signed + timedelta(days=rng.randint(0, 30)),
        "new_salary": make_amount(rng, 700, 7_000),
        "currency": "EUR",
        "new_position": rng.choice(_POSITIONS)[0],
    }


def _draw_amendment(v: dict[str, Any]) -> Sheet:
    s = Sheet()
    s.text(105, 22, "ДОПЪЛНИТЕЛНО СПОРАЗУМЕНИЕ", 15, True, "c")
    s.text(105, 29, f"№ {v['doc_number']} / {date_text(v['doc_date'])}", 10, False, "c")
    ref = f"към трудов договор № {v['contract_ref']} / {date_text(v['contract_date'])}"
    s.text(105, 36, ref, 10, False, "c")
    y = clauses(
        s,
        50,
        (
            f"Работодател: {v['employer_name']}",
            f"Работник или служител: {v['person_name']}",
            f"ЕГН: {v['person_id']}",
            "На основание чл. 119 от Кодекса на труда страните се споразумяха:",
            f"1. Нова длъжност: {v['new_position']}",
            f"2. Ново основно месечно възнаграждение: {fmt_money(v['new_salary'])} EUR",
            f"3. Считано от: {date_text(v['effective_on'])}",
            "4. Останалите условия на договора не се променят.",
        ),
    )
    signatures(s, y + 14, "За работодателя", "Служител")
    return s


_TERMINATION = ("чл. 325, ал. 1, т. 1", "чл. 326, ал. 1", "чл. 328, ал. 1, т. 2", "чл. 331")


def _termination_values(rng: random.Random) -> dict[str, Any]:
    signed = make_date(rng)
    return {
        "doc_number": str(rng.randint(1, 400)),
        "doc_date": signed,
        "employer_name": make_company(rng),
        "employer_eik": make_eik(rng),
        **person_values(rng),
        "basis": f"{rng.choice(_TERMINATION)} от Кодекса на труда",
        "end_date": signed + timedelta(days=rng.randint(0, 30)),
        "leave_days_paid": str(rng.randint(1, 25)),
    }


def _draw_termination(v: dict[str, Any]) -> Sheet:
    s = Sheet()
    s.text(22, 18, f"Работодател: {v['employer_name']}", 10)
    s.text(22, 25, f"ЕИК на работодателя: {v['employer_eik']}", 10)
    s.text(105, 40, f"ЗАПОВЕД № {v['doc_number']} / {date_text(v['doc_date'])}", 14, True, "c")
    s.text(105, 50, "ПРЕКРАТЯВАМ", 12, True, "c")
    s.text(105, 57, "трудовото правоотношение", 10, False, "c")
    y = clauses(
        s,
        70,
        (
            f"на лицето: {v['person_name']}",
            f"ЕГН: {v['person_id']}",
            f"на основание: {v['basis']}",
            f"считано от: {date_text(v['end_date'])}",
            f"Неизползван платен отпуск, дни за обезщетение: {v['leave_days_paid']}",
        ),
    )
    signatures(s, y + 14, "Работодател", "Връчена на")
    return s


def _sick_note_values(rng: random.Random) -> dict[str, Any]:
    start = make_date(rng)
    days = rng.randint(1, 30)
    again = rng.random() < 0.4
    return {
        "sick_note_number": f"{rng.choice('ЕР')}{start.year}{rng.randint(0, 9_999_999):07d}",
        **person_values(rng),
        "employer_eik": make_eik(rng),
        "period_from": start,
        "period_to": start + timedelta(days=days - 1),
        "days": str(days),
        "continuation": again,
    }


def _draw_sick_note(v: dict[str, Any]) -> Sheet:
    s = Sheet(size=A5)
    s.text(74, 14, "БОЛНИЧЕН ЛИСТ", 14, True, "c")
    s.text(74, 20, "за временна неработоспособност", 8.5, False, "c")
    s.hline(8, 140, 24)
    lines = (
        ("Уникален номер:", v["sick_note_number"]),
        ("Име на осигуреното лице:", v["person_name"]),
        ("ЕГН:", v["person_id"]),
        ("ЕИК на осигурителя:", v["employer_eik"]),
        ("Отпуск от:", date_text(v["period_from"])),
        ("Отпуск до:", date_text(v["period_to"])),
        ("Общо дни:", v["days"]),
    )
    y = 32.0
    for label, value in lines:
        s.text(12, y, label, 9)
        s.text(70, y, value, 10)
        y += 8
    s.text(12, y, f"{tick_box(not v['continuation'])} Първичен", 9.5)
    y += 7
    s.text(12, y, f"{tick_box(v['continuation'])} Продължение", 9.5)
    s.hline(8, 140, y + 5)
    s.text(12, y + 13, f"Диагноза: {DUMMY_DIAGNOSIS}", 9.5)
    s.text(12, y + 21, f"МКБ код: {DUMMY_ICD}", 9.5)
    s.text(12, y + 29, "Режим на лечение: домашен-амбулаторен", 9.5)
    s.hline(8, 140, y + 34)
    s.text(12, y + 42, "Лекуващ лекар: ................", 9)
    return s


def _telk_values(rng: random.Random) -> dict[str, Any]:
    issued = make_date(rng)
    values: dict[str, Any] = {
        "doc_number": str(rng.randint(1_000, 9_999)),
        "doc_date": issued,
        **person_values(rng),
        "percent": str(rng.randint(10, 100)),
        "onset": issued - timedelta(days=rng.randint(30, 2_000)),
        "for_life": rng.random() < 0.4,
    }
    if not values["for_life"]:
        values["valid_to"] = issued + timedelta(days=rng.choice((365, 730, 1_095)))
    return values


def _draw_telk(v: dict[str, Any]) -> Sheet:
    """The decision of a medical board; the medical block is a dummy, as on the sick note."""
    s = Sheet()
    s.text(105, 18, "ЕКСПЕРТНО РЕШЕНИЕ", 15, True, "c")
    s.text(105, 25, "ТЕЛК Образец", 10, False, "c")
    y = s.rows(
        38,
        (
            ("Решение номер:", v["doc_number"]),
            ("Дата на решението:", date_text(v["doc_date"])),
            ("Име на освидетелстваното лице:", v["person_name"]),
            ("ЕГН:", v["person_id"]),
        ),
    )
    s.hline(15, 195, y)
    s.text(24, y + 8, f"Водеща диагноза: {DUMMY_DIAGNOSIS}", 9.5)
    s.text(24, y + 15, f"МКБ код: {DUMMY_ICD}", 9.5)
    s.text(24, y + 22, "Мотиви: макетен текст на комисията", 9.5)
    s.hline(15, 195, y + 27)
    y = s.rows(
        y + 36,
        (
            ("Намалена работоспособност в проценти:", v["percent"]),
            ("Дата на инвалидизиране:", date_text(v["onset"])),
        ),
    )
    if "valid_to" in v:
        y = s.rows(y, (("Срок на решението до:", date_text(v["valid_to"])),))
    s.text(24, y + 2, f"{tick_box(v['for_life'])} Пожизнен срок", 9.5)
    return s


BUILDERS: dict[tuple[str, str], Builder] = {
    ("employment_contract", "standard"): (_contract_values, _draw_contract),
    ("employment_amendment", "standard"): (_amendment_values, _draw_amendment),
    ("termination_order", "standard"): (_termination_values, _draw_termination),
    ("sick_note", "standard"): (_sick_note_values, _draw_sick_note),
    ("telk_decision", "standard"): (_telk_values, _draw_telk),
}

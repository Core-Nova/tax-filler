"""Letters of the revenue agency: a request for documents, a mismatch notice, the protocol of a
filed declaration and the list of obligations. Plain text headers without any emblem, officers
that do not exist."""

from __future__ import annotations

import random
from datetime import date, timedelta
from decimal import Decimal
from typing import Any

from .core import (
    A5_LANDSCAPE,
    Builder,
    Sheet,
    date_text,
    draw_labelled,
    fmt_money,
    make_amount,
    make_company,
    make_eik,
)
from .trade import make_date

_AGENCY = "НАЦИОНАЛНА АГЕНЦИЯ ЗА ПРИХОДИТЕ"
_DECLARATIONS = ("Справка-декларация по ЗДДС", "Декларация обр. 1", "Декларация обр. 6",
                 "Годишна данъчна декларация")  # fmt: skip


def _month(rng: random.Random) -> tuple[date, date]:
    start = make_date(rng).replace(day=1)
    return start, (start + timedelta(days=32)).replace(day=1) - timedelta(days=1)


def _letter_values(rng: random.Random) -> dict[str, Any]:
    start, end = _month(rng)
    sent = end + timedelta(days=rng.randint(20, 120))
    return {
        "doc_number": f"ОБР-{rng.randint(1_000, 99_999)}",
        "doc_date": sent,
        "recipient_name": make_company(rng),
        "recipient_eik": make_eik(rng),
        "period_from": start,
        "period_to": end,
        "due_days": rng.choice(("7", "10", "14")),
    }


def _draw_letterhead(s: Sheet, v: dict[str, Any]) -> float:
    s.text(105, 16, _AGENCY, 11, True, "c")
    s.text(105, 22, "ТД на НАП Образец", 9, False, "c")
    return s.rows(
        34,
        (
            ("Изх. №:", v["doc_number"]),
            ("Дата:", date_text(v["doc_date"])),
            ("До:", v["recipient_name"]),
            ("ЕИК/Булстат:", v["recipient_eik"]),
        ),
    )


def _draw_due(s: Sheet, y: float, v: dict[str, Any]) -> None:
    s.text(24, y, f"в срок до {v['due_days']} дни от получаването на този документ.", 10)
    s.text(24, y + 12, "Орган по приходите: Образец Образцов", 9)


def _request_values(rng: random.Random) -> dict[str, Any]:
    return _letter_values(rng) | {
        "requested": rng.choice(
            ("дневници за покупки и продажби", "фактури и договори", "банкови извлечения")
        )
    }


def _draw_request(v: dict[str, Any]) -> Sheet:
    s = Sheet()
    y = _draw_letterhead(s, v)
    s.text(105, y + 6, "ИСКАНЕ ЗА ПРЕДСТАВЯНЕ НА ДОКУМЕНТИ", 13, True, "c")
    s.text(105, y + 13, "И ПИСМЕНИ ОБЯСНЕНИЯ ОТ ЗАДЪЛЖЕНО ЛИЦЕ", 11, True, "c")
    s.text(24, y + 24, "На основание чл. 37, ал. 3 и чл. 56 от ДОПК следва да представите:", 10)
    y = s.rows(
        y + 33,
        (
            ("Искани документи:", v["requested"]),
            ("За период от:", date_text(v["period_from"])),
            ("За период до:", date_text(v["period_to"])),
        ),
    )
    _draw_due(s, y + 4, v)
    return s


def _mismatch_values(rng: random.Random) -> dict[str, Any]:
    return _letter_values(rng) | {"declaration": rng.choice(_DECLARATIONS), "due_days": "14"}


def _draw_mismatch(v: dict[str, Any]) -> Sheet:
    s = Sheet()
    y = _draw_letterhead(s, v)
    s.text(105, y + 6, "ПОКАНА", 15, True, "c")
    s.text(105, y + 13, "на основание чл. 103 от ДОПК", 10, False, "c")
    s.text(
        24, y + 24, "При проверка на подадена от Вас декларация са установени несъответствия:", 10
    )
    y = s.rows(
        y + 33,
        (
            ("Вид на декларацията:", v["declaration"]),
            ("За период от:", date_text(v["period_from"])),
            ("За период до:", date_text(v["period_to"])),
        ),
    )
    s.text(24, y + 4, "Следва да отстраните несъответствията", 10)
    _draw_due(s, y + 12, v)
    return s


def _protocol_values(rng: random.Random) -> dict[str, Any]:
    start, end = _month(rng)
    return {
        "incoming_number": f"{rng.randint(1_000, 9_999)}И{rng.randint(1_000_000, 9_999_999)}",
        "filed_at": end + timedelta(days=rng.randint(1, 25)),
        "form": rng.choice(_DECLARATIONS),
        "filer_eik": make_eik(rng),
        "period_from": start,
        "period_to": end,
        "result": rng.choice(("Приета", "Приета", "Отхвърлена")),
    }


def _draw_protocol(v: dict[str, Any]) -> Sheet:
    s = Sheet(size=A5_LANDSCAPE)
    s.text(105, 16, "ПРОТОКОЛ", 15, True, "c")
    s.text(105, 23, "за приемане на данни, подадени по електронен път", 9, False, "c")
    s.rows(
        36,
        (
            ("Входящ номер:", v["incoming_number"]),
            ("Дата на подаване:", date_text(v["filed_at"])),
            ("Вид документ:", v["form"]),
            ("ЕИК на задълженото лице:", v["filer_eik"]),
            ("За период от:", date_text(v["period_from"])),
            ("За период до:", date_text(v["period_to"])),
            ("Статус:", v["result"]),
        ),
        8.0,
    )
    return s


OBLIGATION_ROWS = 8
_KINDS = ("ДДС", "Корпоративен данък", "Данък по чл. 42", "Осигуровки ДОО", "Осигуровки ЗО")
_COLUMNS = (("kind", "Вид задължение", 24, "l"), ("period", "Период", 92, "l"),
            ("principal", "Главница", 150, "r"), ("interest", "Лихва", 184, "r"))  # fmt: skip


def _obligations_values(rng: random.Random) -> dict[str, Any]:
    issued = make_date(rng)
    values: dict[str, Any] = {
        "addressee_name": make_company(rng),
        "addressee_eik": make_eik(rng),
        "as_of": issued,
    }
    principal, interest = Decimal("0.00"), Decimal("0.00")
    for n in range(1, rng.randint(0, 6) + 1):
        due, late = make_amount(rng, 20, 5_000), make_amount(rng, 0, 200)
        values[f"row_{n}_kind"] = rng.choice(_KINDS)
        values[f"row_{n}_period"] = f"{rng.randint(1, 12):02d}.{issued.year - 1}"
        values[f"row_{n}_principal"], values[f"row_{n}_interest"] = due, late
        principal, interest = principal + due, interest + late
    return values | {
        "principal_total": principal,
        "interest_total": interest,
        "total": principal + interest,
    }


def _draw_obligations(v: dict[str, Any]) -> Sheet:
    s = Sheet()
    s.text(105, 18, "СПРАВКА ЗА ЗАДЪЛЖЕНИЯТА", 15, True, "c")
    s.text(105, 25, "публични вземания, събирани от НАП", 9, False, "c")
    s.rows(
        38,
        (
            ("Задължено лице:", v["addressee_name"]),
            ("ЕИК на задълженото лице:", v["addressee_eik"]),
            ("Към дата:", date_text(v["as_of"])),
        ),
    )
    y = 70.0
    for _, caption, x, align in _COLUMNS:
        s.text(x, y, caption, 9, True, align)
    s.hline(20, 190, y + 2.5)
    for n in range(1, OBLIGATION_ROWS + 1):
        if f"row_{n}_kind" not in v:
            break
        y += 8
        for key, _, x, align in _COLUMNS:
            raw = v[f"row_{n}_{key}"]
            s.text(x, y, fmt_money(raw) if isinstance(raw, Decimal) else raw, 9, False, align)
    if "row_1_kind" not in v:
        y += 8
        s.text(24, y, "Няма задължения", 9)
    s.hline(20, 190, y + 3)
    for label, key in (
        ("Всичко главници:", "principal_total"),
        ("Всичко лихви:", "interest_total"),
        ("Общо дължимо:", "total"),
    ):
        y += 10
        draw_labelled(s, y, label, fmt_money(v[key]), right=True)
    return s


BUILDERS: dict[tuple[str, str], Builder] = {
    ("nra_document_request", "standard"): (_request_values, _draw_request),
    ("nra_mismatch_notice", "standard"): (_mismatch_values, _draw_mismatch),
    ("declaration_receipt_protocol", "standard"): (_protocol_values, _draw_protocol),
    ("nra_obligations_statement", "standard"): (_obligations_values, _draw_obligations),
}

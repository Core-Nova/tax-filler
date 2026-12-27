"""Contracts of people and firms, and the decision of a company's owner."""

from __future__ import annotations

import random
from datetime import timedelta
from typing import Any

from .core import (
    Builder,
    Sheet,
    date_text,
    fmt_money,
    make_amount,
    make_company,
    make_egn,
    make_eik,
    make_person,
)
from .employment import clauses, person_values, signatures
from .trade import make_date

_ADDRESSES = ("гр. Примерград, ул. Образцова 5, ап. 3", "гр. Тестово, бул. Макетен 18, ет. 2",
              "с. Измислено, ул. Първа 9")  # fmt: skip


def _rental_values(rng: random.Random) -> dict[str, Any]:
    signed = make_date(rng)
    start = signed + timedelta(days=rng.randint(0, 20))
    landlord, female = make_person(rng)
    return {
        "doc_date": signed,
        "landlord_name": landlord,
        "landlord_id": make_egn(rng, female=female),
        "tenant_name": make_company(rng),
        "tenant_eik": make_eik(rng),
        "property_address": rng.choice(_ADDRESSES),
        "monthly_rent": make_amount(rng, 150, 2_500),
        "currency": "EUR",
        "period_from": start,
        "period_to": start + timedelta(days=364),
    }


def _draw_rental(v: dict[str, Any]) -> Sheet:
    s = Sheet()
    s.text(105, 22, "ДОГОВОР ЗА НАЕМ", 16, True, "c")
    s.text(105, 29, "на недвижим имот", 10, False, "c")
    y = clauses(
        s,
        42,
        (
            f"Днес, {date_text(v['doc_date'])}, се сключи този договор между:",
            f"Наемодател: {v['landlord_name']}",
            f"ЕГН на наемодателя: {v['landlord_id']}",
            f"Наемател: {v['tenant_name']}",
            f"ЕИК на наемателя: {v['tenant_eik']}",
            "1. Наемодателят предоставя за ползване имота, описан по-долу.",
            f"Адрес на имота: {v['property_address']}",
            f"2. Месечна наемна цена: {fmt_money(v['monthly_rent'])} EUR",
            "3. Наемът се плаща до пето число на месеца по банков път.",
            f"4. Начало на наема: {date_text(v['period_from'])}",
            f"5. Край на наема: {date_text(v['period_to'])}",
            "6. Наемателят връща имота в състоянието, в което го е приел.",
        ),
    )
    signatures(s, y + 14, "НАЕМОДАТЕЛ", "НАЕМАТЕЛ")
    return s


_TASKS = ("превод на текстове", "изработка на уебсайт", "лекции по проект", "дизайн на каталог")


def _civil_values(rng: random.Random) -> dict[str, Any]:
    signed = make_date(rng)
    return {
        "doc_number": str(rng.randint(1, 500)),
        "doc_date": signed,
        "issuer_name": make_company(rng),
        "issuer_eik": make_eik(rng),
        **person_values(rng),
        "subject": rng.choice(_TASKS),
        "fee": make_amount(rng, 80, 5_000),
        "currency": "EUR",
        "term_to": signed + timedelta(days=rng.randint(10, 200)),
    }


def _draw_civil(v: dict[str, Any]) -> Sheet:
    s = Sheet()
    title = f"ГРАЖДАНСКИ ДОГОВОР № {v['doc_number']} / {date_text(v['doc_date'])}"
    s.text(105, 22, title, 14, True, "c")
    y = clauses(
        s,
        38,
        (
            f"ВЪЗЛОЖИТЕЛ: {v['issuer_name']}",
            f"ЕИК на възложителя: {v['issuer_eik']}",
            f"ИЗПЪЛНИТЕЛ: {v['person_name']}",
            f"ЕГН на изпълнителя: {v['person_id']}",
            f"1. Предмет на договора: {v['subject']}",
            f"2. Възнаграждение: {fmt_money(v['fee'])} EUR",
            f"3. Срок за изпълнение до: {date_text(v['term_to'])}",
            "4. Възнаграждението се изплаща след приемане на работата.",
        ),
    )
    signatures(s, y + 14, "Първа страна", "Втора страна")
    return s


def _decision_values(rng: random.Random) -> dict[str, Any]:
    signed = make_date(rng)
    profit = make_amount(rng, 5_000, 200_000)
    return {
        "doc_number": str(rng.randint(1, 60)),
        "doc_date": signed,
        "company_name": make_company(rng),
        "company_eik": make_eik(rng),
        "year": str(signed.year - 1),
        "profit": profit,
        "dividend": (profit / 2).quantize(profit),
    }


def _draw_decision(v: dict[str, Any]) -> Sheet:
    s = Sheet()
    s.text(105, 22, "РЕШЕНИЕ НА ЕДНОЛИЧНИЯ СОБСТВЕНИК", 14, True, "c")
    s.text(105, 29, f"№ {v['doc_number']} / {date_text(v['doc_date'])}", 10, False, "c")
    y = clauses(
        s,
        42,
        (
            f"Дружество: {v['company_name']}",
            f"ЕИК на дружеството: {v['company_eik']}",
            f"1. Приема годишния финансов отчет за година: {v['year']}",
            f"2. Печалба след данъци: {fmt_money(v['profit'])}",
            f"3. Разпределя дивидент: {fmt_money(v['dividend'])}",
            "4. Остатъкът от печалбата се отнася в неразпределена печалба.",
        ),
    )
    signatures(s, y + 14, "Едноличен собственик", "Управител")
    return s


BUILDERS: dict[tuple[str, str], Builder] = {
    ("rental_contract", "standard"): (_rental_values, _draw_rental),
    ("civil_contract", "standard"): (_civil_values, _draw_civil),
    ("owner_decision", "standard"): (_decision_values, _draw_decision),
}

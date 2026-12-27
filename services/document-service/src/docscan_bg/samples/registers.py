"""Papers of municipalities, registers and administrations: local taxes, the tax valuation, the
status of a company, the VAT registration and a penalty. Issuers are made up, no emblems."""

from __future__ import annotations

import random
from datetime import timedelta
from decimal import Decimal
from typing import Any

from .core import (
    CENT,
    Builder,
    Sheet,
    date_text,
    make_amount,
    make_company,
    make_eik,
    make_iban,
    make_person,
    tick_box,
)
from .trade import make_date


def _local_tax_values(rng: random.Random) -> dict[str, Any]:
    building, waste, vehicle = (make_amount(rng, 10, 400) for _ in range(3))
    return {
        "party_number": f"{rng.randint(1_000, 9_999)}H{rng.randint(100_000, 999_999)}",
        "addressee_name": make_person(rng)[0],
        "year": str(rng.randint(2025, 2026)),
        "property_tax": building,
        "waste_fee": waste,
        "vehicle_tax": vehicle,
        "total": building + waste + vehicle,
        "iban": make_iban(rng),
        "payment_code": rng.choice(("442100", "442300", "442400")),
    }


def _draw_local_tax(v: dict[str, Any]) -> Sheet:
    s = Sheet()
    s.text(105, 16, "ОБЩИНА ПРИМЕРГРАД", 11, True, "c")
    s.text(105, 22, "Дирекция Местни данъци и такси", 9, False, "c")
    s.text(105, 34, "СЪОБЩЕНИЕ", 15, True, "c")
    s.text(105, 41, "за задълженията на лицето за годината", 9.5, False, "c")
    y = s.rows(
        54,
        (
            ("Партиден номер:", v["party_number"]),
            ("Задължено лице:", v["addressee_name"]),
            ("За година:", v["year"]),
        ),
    )
    s.hline(15, 195, y)
    y = s.amounts(
        y + 8,
        (
            ("Данък върху недвижимите имоти:", v["property_tax"]),
            ("Такса битови отпадъци:", v["waste_fee"]),
            ("Данък върху превозните средства:", v["vehicle_tax"]),
            ("Общо за годината:", v["total"]),
        ),
    )
    s.hline(15, 195, y)
    s.rows(y + 8, (("IBAN на общината:", v["iban"]), ("Код за вид плащане:", v["payment_code"])))
    s.text(24, y + 28, "Първа вноска до 30 юни, втора вноска до 31 октомври.", 9)
    return s


def _valuation_values(rng: random.Random) -> dict[str, Any]:
    issued = make_date(rng)
    parcel = f"{rng.randint(10_000, 99_999)}.{rng.randint(100, 999)}.{rng.randint(1, 99)}"
    first_half = issued.month <= 6
    until = issued.replace(month=6, day=30) if first_half else issued.replace(month=12, day=31)
    return {
        "doc_number": str(rng.randint(1_000, 99_999)),
        "doc_date": issued,
        "property_id": parcel,
        "property_address": rng.choice(
            ("ул. Образцова 5, ап. 3", "бул. Макетен 18", "ул. Първа 9")
        ),
        "owner_name": make_person(rng)[0],
        "valuation": make_amount(rng, 5_000, 300_000),
        "has_debts": rng.random() < 0.3,
        "valid_to": until,
    }


def _draw_valuation(v: dict[str, Any]) -> Sheet:
    s = Sheet()
    s.text(105, 16, "ОБЩИНА ПРИМЕРГРАД", 11, True, "c")
    s.text(105, 30, "УДОСТОВЕРЕНИЕ ЗА ДАНЪЧНА ОЦЕНКА", 14, True, "c")
    s.text(105, 37, "по чл. 264, ал. 1 от ДОПК", 10, False, "c")
    y = s.rows(
        50,
        (
            ("Изх. номер:", v["doc_number"]),
            ("Дата на издаване:", date_text(v["doc_date"])),
            ("Собственик:", v["owner_name"]),
            ("Идентификатор на имота:", v["property_id"]),
            ("Адрес на имота:", v["property_address"]),
        ),
    )
    y = s.amounts(y + 3, (("Данъчна оценка на имота:", v["valuation"]),))
    s.text(24, y + 4, f"{tick_box(v['has_debts'])} Има непогасени данъчни задължения за имота", 9.5)
    s.rows(y + 14, (("Валидно до:", date_text(v["valid_to"])),))
    return s


def _status_values(rng: random.Random) -> dict[str, Any]:
    return {
        "company_eik": make_eik(rng),
        "company_name": rng.choice(("Примерен Софтуер", "Образцова Търговия", "Тестов Консулт")),
        "legal_form": rng.choice(
            ("Дружество с ограничена отговорност", "Еднолично дружество с ограничена отговорност")
        ),
        "seat": rng.choice(("гр. Примерград, ул. Образцова 5", "гр. Тестово, бул. Макетен 18")),
        "managers": make_person(rng)[0],
        "capital": Decimal(rng.randint(1, 50_000)).quantize(CENT),
        "as_of": make_date(rng),
    }


def _draw_status(v: dict[str, Any]) -> Sheet:
    s = Sheet()
    s.text(105, 16, "ТЪРГОВСКИ РЕГИСТЪР", 11, True, "c")
    s.text(105, 28, "УДОСТОВЕРЕНИЕ", 15, True, "c")
    s.text(105, 35, "за актуално състояние", 10, False, "c")
    y = s.rows(
        50,
        (
            ("1. ЕИК/ПИК:", v["company_eik"]),
            ("2. Фирма:", v["company_name"]),
            ("3. Правна форма:", v["legal_form"]),
            ("5. Седалище и адрес:", v["seat"]),
            ("7. Управители:", v["managers"]),
        ),
        8.0,
    )
    y = s.amounts(y, (("32. Капитал, размер:", v["capital"]),), 8.0)
    s.rows(y + 6, (("Състояние към дата:", date_text(v["as_of"])),))
    return s


def _vat_values(rng: random.Random) -> dict[str, Any]:
    issued, eik = make_date(rng), make_eik(rng)
    return {
        "doc_number": str(rng.randint(100_000_000, 999_999_999)),
        "doc_date": issued,
        "recipient_name": make_company(rng),
        "recipient_eik": eik,
        "vat_number": "BG" + eik,
        "registered_from": issued + timedelta(days=rng.randint(1, 20)),
        "basis": rng.choice(("чл. 96, ал. 1 от ЗДДС", "чл. 100, ал. 1 от ЗДДС", "чл. 97а от ЗДДС")),
    }


def _draw_vat(v: dict[str, Any]) -> Sheet:
    s = Sheet()
    s.text(105, 16, "НАЦИОНАЛНА АГЕНЦИЯ ЗА ПРИХОДИТЕ", 11, True, "c")
    s.text(105, 22, "ТД на НАП Образец", 9, False, "c")
    s.text(105, 36, "АКТ ЗА РЕГИСТРАЦИЯ", 15, True, "c")
    s.text(105, 43, "по Закона за данък върху добавената стойност", 9.5, False, "c")
    s.rows(
        58,
        (
            ("Номер на акта:", v["doc_number"]),
            ("Дата на издаване:", date_text(v["doc_date"])),
            ("Наименование на лицето:", v["recipient_name"]),
            ("ЕИК на лицето:", v["recipient_eik"]),
            ("ИН по ЗДДС:", v["vat_number"]),
            ("Дата на регистрация:", date_text(v["registered_from"])),
            ("Основание за регистрация:", v["basis"]),
        ),
        8.0,
    )
    return s


def _penalty_values(rng: random.Random) -> dict[str, Any]:
    issued = make_date(rng)
    return {
        "doc_number": str(rng.randint(10_000, 999_999)),
        "doc_date": issued,
        "issuer_name": rng.choice(("Община Примерград", "ТД на НАП Образец")),
        "addressee_name": make_company(rng),
        "addressee_eik": make_eik(rng),
        "law": rng.choice(("чл. 179, ал. 1 от ЗДДС", "чл. 80, ал. 1 от ЗДДФЛ")),
        "penalty": make_amount(rng, 50, 2_000),
        "currency": "EUR",
        "served_on": issued + timedelta(days=rng.randint(1, 60)),
    }


def _draw_penalty(v: dict[str, Any]) -> Sheet:
    s = Sheet()
    title = f"НАКАЗАТЕЛНО ПОСТАНОВЛЕНИЕ № {v['doc_number']}"
    s.text(105, 22, title, 13, True, "c")
    s.text(105, 29, "по Закона за административните нарушения и наказания", 9, False, "c")
    y = s.rows(
        44,
        (
            ("Дата на издаване:", date_text(v["doc_date"])),
            ("Издадено от:", v["issuer_name"]),
            ("Нарушител:", v["addressee_name"]),
            ("ЕИК на нарушителя:", v["addressee_eik"]),
            ("Нарушена разпоредба:", v["law"]),
        ),
    )
    y = s.amounts(y + 3, (("Наложена санкция, размер:", v["penalty"]),))
    s.rows(y, (("Валута:", v["currency"]),))
    s.hline(15, 195, y + 16)
    s.rows(y + 26, (("Връчено на дата:", date_text(v["served_on"])),))
    s.text(24, y + 36, "Постановлението подлежи на обжалване пред районния съд.", 9)
    return s


BUILDERS: dict[tuple[str, str], Builder] = {
    ("local_tax_notice", "standard"): (_local_tax_values, _draw_local_tax),
    ("property_valuation_certificate", "standard"): (_valuation_values, _draw_valuation),
    ("company_status_certificate", "standard"): (_status_values, _draw_status),
    ("vat_registration_act", "standard"): (_vat_values, _draw_vat),
    ("penalty_act", "standard"): (_penalty_values, _draw_penalty),
}

"""Synthetic texts of the documents a practice receives (AF12): generated, never a real person,
company or
account. Companies and identifiers come from docscan_bg.samples (fake names, valid checksums, the
reserved
TEST bank code). ``noisy`` swaps Cyrillic letters for their Latin lookalikes the way OCR output
does."""

from __future__ import annotations

import random
from dataclasses import dataclass, field
from decimal import Decimal

from docscan_bg.samples import (
    Sheet,
    fmt_money,
    make_company,
    make_eik,
    make_iban,
    render_pdf,
)

_TO_LATIN = {
    "а": "a",
    "е": "e",
    "о": "o",
    "р": "p",
    "с": "c",
    "х": "x",
    "у": "y",
    "к": "k",
    "м": "m",
    "н": "h",
    "т": "t",
}
BANKS = (
    ("УниКредит Булбанк АД", "unicredit_bulbank", "Начално салдо", "Крайно салдо"),
    ("Банка ДСК ЕАД", "dsk", "Салдо в началото на периода", "Салдо в края на периода"),
    ("Обединена българска банка АД", "ubb", "Начален баланс", "Краен баланс"),
    ("Райфайзенбанк (България) ЕАД", "raiffeisen", "Наличност в началото", "Наличност в края"),
    ("Пощенска банка АД", "postbank", "Начално състояние", "Крайно състояние"),
)
MONTHS = (
    "януари",
    "февруари",
    "март",
    "април",
    "май",
    "юни",
    "юли",
    "август",
    "септември",
    "октомври",
    "ноември",
    "декември",
)


@dataclass(frozen=True)
class Sample:
    name: str
    text: str
    kind: str | None  # the folder kind it must get; None: a person must sort it
    doc_type: str | None = None
    own: tuple[str, ...] = ()
    fields: dict[str, str] = field(default_factory=dict)


def noisy(text: str, rng: random.Random, share: float = 0.25) -> str:
    """Every so often a Cyrillic letter is read as its Latin twin (what mixed-script OCR does)."""
    return "".join(_TO_LATIN.get(c, c) if rng.random() < share else c for c in text)


def _money(rng: random.Random) -> tuple[str, str]:
    cents = rng.randint(10_000, 9_999_999)
    return fmt_money(Decimal(cents) / 100), f"{cents / 100:.2f}"


def _date(rng: random.Random, year: int = 2025) -> tuple[str, str]:
    d, m = rng.randint(1, 28), rng.randint(1, 12)
    return f"{d:02d}.{m:02d}.{year}", f"{year}-{m:02d}-{d:02d}"


def invoice(rng: random.Random, direction: str = "sales", title: str = "ФАКТУРА") -> Sample:
    issuer, buyer = make_eik(rng), make_eik(rng)
    number = f"{rng.randint(1, 9_999_999_999):010d}"
    shown, iso = _date(rng)
    text, amount = _money(rng)
    body = f"""{title} № {number}
Оригинал
Дата на издаване: {shown}
Дата на данъчно събитие: {shown}
Доставчик: {make_company(rng)}
ЕИК: {issuer}   ИН по ЗДДС: BG{issuer}
гр. София, ул. Тестова {rng.randint(1, 99)}
Получател: {make_company(rng)}
ЕИК: {buyer}
Описание на стоката или услугата, количество, единична цена
Данъчна основа 20%: {text}
ДДС 20%: {text}
Сума за плащане: {text} лв.
Плащане по банков път"""
    own = issuer if direction == "sales" else buyer
    kind = "sales_invoices" if direction == "sales" else "purchase_invoices"
    expected = {
        "number": number,
        "date": iso,
        "issuer_eik": issuer,
        "recipient_eik": buyer,
        "amount": amount,
    }
    return Sample(f"invoice-{direction}", body, kind, "invoice", (own,), expected)


def credit_note(rng: random.Random) -> Sample:
    issuer, buyer = make_eik(rng), make_eik(rng)
    number = f"{rng.randint(1, 9_999_999_999):010d}"
    shown, iso = _date(rng)
    text, amount = _money(rng)
    body = f"""КРЕДИТНО ИЗВЕСТИЕ № {number}
към фактура № {rng.randint(1, 999_999):010d}
Дата на издаване: {shown}
Доставчик: {make_company(rng)}
ЕИК: {issuer}
Получател: {make_company(rng)}
ЕИК: {buyer}
Причина: връщане на стока
Данъчна основа: {text}
ДДС: {text}
Общо: {text} лв."""
    return Sample(
        "credit-note",
        body,
        "sales_invoices",
        "credit_note",
        (issuer,),
        {"number": number, "date": iso, "issuer_eik": issuer, "amount": amount},
    )


def debit_note(rng: random.Random) -> Sample:
    issuer, buyer = make_eik(rng), make_eik(rng)
    number = f"{rng.randint(1, 9_999_999_999):010d}"
    shown, iso = _date(rng)
    text, amount = _money(rng)
    body = f"""ДЕБИТНО ИЗВЕСТИЕ № {number}
към фактура № {rng.randint(1, 999_999):010d}
Дата на издаване: {shown}
Продавач: {make_company(rng)}
ЕИК: {issuer}
Купувач: {make_company(rng)}
ЕИК: {buyer}
Данъчна основа: {text}
ДДС: {text}
Общо за плащане: {text} лв."""
    return Sample(
        "debit-note",
        body,
        "purchase_invoices",
        "debit_note",
        (buyer,),
        {"number": number, "date": iso, "issuer_eik": issuer, "amount": amount},
    )


def bank_statement(rng: random.Random, bank: int = 0) -> Sample:
    name, layout, opening_label, closing_label = BANKS[bank % len(BANKS)]
    month = rng.randint(1, 12)
    iban = make_iban(rng)
    first, last = f"01.{month:02d}.2025", f"28.{month:02d}.2025"
    opening, closing = _money(rng), _money(rng)
    lines = "\n".join(
        f"{rng.randint(1, 28):02d}.{month:02d}.2025 {rng.randint(1, 28):02d}.{month:02d}.2025 "
        f"Плащане по фактура № {rng.randint(1, 99999):010d} {_money(rng)[0]}"
        for _ in range(6)
    )
    body = f"""{name}
БАНКОВО ИЗВЛЕЧЕНИЕ
Сметка IBAN: {iban}
Период: {first} - {last}
{opening_label}: {opening[0]}
{closing_label}: {closing[0]}
Дата Вальор Описание Дебит Кредит
{lines}
Общо обороти дебит {_money(rng)[0]} кредит {_money(rng)[0]}"""
    return Sample(
        f"bank-{layout}",
        body,
        "bank_statements",
        "bank_statement",
        (),
        {
            "iban": iban,
            "period_from": f"2025-{month:02d}-01",
            "period_to": f"2025-{month:02d}-28",
            "period": f"2025-{month:02d}",
            "opening_balance": opening[1],
            "closing_balance": closing[1],
        },
    )


def payroll(rng: random.Random) -> Sample:
    employer = make_eik(rng)
    month = rng.randint(1, 12)
    rows = "\n".join(
        f"{i}. Служител {i}  Бруто {_money(rng)[0]}  Осигуровки {_money(rng)[0]}  "
        f"Нето {_money(rng)[0]}"
        for i in range(1, 6)
    )
    body = f"""ВЕДОМОСТ ЗА ЗАПЛАТИ
за месец {MONTHS[month - 1]} 2025
Работодател: {make_company(rng)}
ЕИК: {employer}
Брутно възнаграждение, осигуровки за сметка на работника, данък върху доходите
{rows}
Общо за получаване: {_money(rng)[0]} лв."""
    return Sample(
        "payroll",
        body,
        "payroll",
        "payroll_sheet",
        (),
        {"period": f"2025-{month:02d}", "issuer_eik": employer},
    )


def contract(rng: random.Random) -> Sample:
    shown, iso = _date(rng)
    body = f"""ДОГОВОР ЗА ИЗПЪЛНЕНИЕ НА УСЛУГИ
Днес, {shown}, в гр. Пловдив, между долуподписаните:
{make_company(rng)}, наричано по-долу ВЪЗЛОЖИТЕЛ, и
{make_company(rng)}, наричано по-долу ИЗПЪЛНИТЕЛ,
се сключи настоящият договор за следното:
Чл. 1. Предмет на договора е извършване на счетоводно обслужване.
Чл. 2. Срок на договора: една година, влиза в сила от подписването му.
За възложителя: ________   За изпълнителя: ________   подписи"""
    return Sample("contract", body, "contracts", "contract", (), {"date": iso})


def nra_letter(rng: random.Random) -> Sample:
    shown, iso = _date(rng)
    number = f"{rng.randint(10, 99)}-{rng.randint(1000, 9999)}-{rng.randint(1, 999)}"
    body = f"""НАЦИОНАЛНА АГЕНЦИЯ ЗА ПРИХОДИТЕ
Териториална дирекция София
Изх. № {number}
Дата: {shown}
До: {make_company(rng)}
Уважаеми дами и господа,
На основание чл. 112 от ДОПК Ви уведомяваме, че в НАП е образувана проверка на задължено лице
по подадена декларация. Моля, представете изисканите документи в срок от 7 дни от получаване на
настоящата покана."""
    return Sample(
        "nra-letter", body, "nra_letters", "nra_letter", (), {"number": number.upper(), "date": iso}
    )


POSITIVE = (
    lambda r: invoice(r, "sales"),
    lambda r: invoice(r, "purchase"),
    credit_note,
    debit_note,
    lambda r: bank_statement(r, r.randint(0, 4)),
    payroll,
    contract,
    nra_letter,
)


def _letter(rng: random.Random) -> Sample:
    body = (
        "Здравей, Мария. Пиша ти за да се уговорим за почивните дни. Ако времето позволява, "
        "ще отидем до планината и ще вземем сандвичи и вода. Кажи ми дали си свободна в събота. "
        "Поздрави на семейството, до скоро."
    )
    return Sample("personal-letter", body, None)


def _proforma(rng: random.Random) -> Sample:
    base = invoice(rng, "sales", "ПРОФОРМА ФАКТУРА")
    return Sample("proforma", base.text + "\nТова не е данъчен документ. Проформа.", None)


def _truncated_invoice(rng: random.Random) -> Sample:
    base = invoice(rng, "sales")
    return Sample(
        "truncated-invoice",
        "\n".join(base.text.splitlines()[:2]) + "\nстраница 1 от 3 продължава",
        None,
    )


def _offer(rng: random.Random) -> Sample:
    body = f"""ОФЕРТА № {rng.randint(1, 9999)}
Доставчик: {make_company(rng)}
Предлагаме Ви следните стоки на посочените цени. Офертата е валидна 30 дни.
Цена без ДДС {_money(rng)[0]} лв. Не е фактура и не е договор, служи за информация на клиента."""
    return Sample("offer", body, None)


def _email_about_nap(rng: random.Random) -> Sample:
    body = (
        "Здравейте, получих писмо от НАП и не разбирам какво иска. Може ли да го погледнете до "
        "края на седмицата? Ще ви го изпратя като снимка. Благодаря предварително за помощта и "
        "съжалявам за безпокойството."
    )
    return Sample("email-about-nra", body, None)


def _unreadable(rng: random.Random) -> Sample:
    return Sample("garbage", "xq zv kk ww jj ## ~~ ^^ lm pq", None)


def _recipe(rng: random.Random) -> Sample:
    body = (
        "Рецепта за баница: две кори, пет яйца, половин килограм сирене и малко кисело мляко. "
        "Смесете яйцата със сиренето, намажете корите и ги наредете в тавата. Печете на средна "
        "температура около четиридесет минути, докато поруменее."
    )
    return Sample("recipe", body, None)


def bad_checksum_invoice(rng: random.Random) -> Sample:
    """An invoice whose issuer ЕИК fails the checksum: still an invoice, but the number is not
    trusted."""
    base = invoice(rng, "sales")
    eik = base.fields["issuer_eik"]
    bad = eik[:-1] + str((int(eik[-1]) + 1) % 10)
    return Sample("invoice-bad-eik", base.text.replace(eik, bad), None, "invoice", (eik,), {})


NEGATIVE = (_letter, _proforma, _truncated_invoice, _offer, _email_about_nap, _unreadable, _recipe)


def positives(seed: int, count: int) -> list[Sample]:
    rng = random.Random(seed)
    return [make(rng) for _ in range(count) for make in POSITIVE]


def negatives(seed: int, count: int) -> list[Sample]:
    rng = random.Random(seed)
    return [make(rng) for _ in range(count) for make in NEGATIVE]


def pdf_of(text: str) -> bytes:
    """A born-digital one-page PDF with the text drawn line by line (a real text layer)."""
    sheet = Sheet()
    for row, line in enumerate(text.splitlines()):
        sheet.text(15.0, 20.0 + 8.0 * row, line, 11)
    return render_pdf(sheet)

"""Documents that are not any supported type."""

from __future__ import annotations

import random

from .core import (
    SampleDoc,
    Sheet,
    make_company,
    make_egn,
    make_eik,
    make_person,
    render_pdf,
)
from .employment import DUMMY_DIAGNOSIS, DUMMY_ICD

PROSE = [
    "общото",
    "събрание",
    "реши",
    "да",
    "одобри",
    "годишния",
    "отчет",
    "на",
    "сдружението",
    "след",
    "обсъждане",
    "на",
    "въпросите",
    "по",
    "дневния",
    "ред",
    "членовете",
    "гласуваха",
    "единодушно",
    "за",
    "предложението",
    "на",
    "управителния",
    "съвет",
    "следващата",
    "среща",
    "ще",
    "се",
    "проведе",
    "в",
    "градския",
    "център",
    "през",
    "месец",
    "октомври",
    "присъстващите",
    "се",
    "запознаха",
    "с",
    "проекта",
    "на",
    "бюджета",
    "и",
    "направиха",
    "бележки",
    "по",
    "раздела",
    "за",
    "разходите",
    "протоколът",
    "се",
    "подписва",
    "от",
    "председателя",
    "и",
    "секретаря",
    "на",
    "събранието",
]


def make_unknown(kind: str, seed: int, index: int) -> SampleDoc:
    """Documents that are not any supported type: ``prose`` (random words), ``proxy`` (a power of
    attorney, which shares labels such as ЕГН and ЕИК with the real forms) and ``epicrisis`` (a
    medical paper nobody has a template for, with the dummy diagnosis)."""
    rng = random.Random(f"{seed}:unknown:{kind}:{index}")
    s = Sheet()
    if kind == "prose":
        s.text(105, 25, "ПРОТОКОЛ ОТ ОБЩО СЪБРАНИЕ", 15, True, "c")
        _prose(s, rng, 45, 28)
    elif kind == "epicrisis":
        s.text(105, 25, "ЕПИКРИЗА", 16, True, "c")
        s.text(20, 45, f"Пациент: {make_person(rng)[0]}")
        s.text(20, 53, f"Диагноза: {DUMMY_DIAGNOSIS} {DUMMY_ICD}")
    else:
        name, female = make_person(rng)
        s.text(105, 25, "ПЪЛНОМОЩНО", 16, True, "c")
        s.text(20, 55, f"Упълномощител: {name}")
        s.text(20, 63, f"ЕГН: {make_egn(rng, female=female)}")
        s.text(20, 71, f"Управител на: {make_company(rng)}")
        s.text(20, 79, f"ЕИК: {make_eik(rng)}")
        s.text(20, 87, f"Упълномощено лице: {make_person(rng)[0]}")
        s.text(20, 95, "Срок на пълномощното: 12 месеца")
        _prose(s, rng, 115, 10)
    return SampleDoc("unknown", kind, {}, render_pdf(s))


def _prose(s: Sheet, rng: random.Random, y: float, lines: int) -> None:
    for _ in range(lines):
        line = " ".join(rng.choice(PROSE) for _ in range(rng.randint(10, 14)))
        s.text(20, y, line[:95], 10)
        y += 7.5

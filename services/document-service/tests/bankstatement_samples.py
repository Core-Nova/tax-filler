"""Synthetic bank statements for AF41: camt.053 and MT940 built from made-up accounts (reserved
``TEST`` bank code, valid mod-97 check digits) and made-up companies. Never a real bank's data."""

from __future__ import annotations

import random
from dataclasses import dataclass
from datetime import date, timedelta
from decimal import Decimal

from docscan_bg.samples import make_iban

NS = "urn:iso:std:iso:20022:tech:xsd:camt.053.001.08"


@dataclass(frozen=True)
class Line:
    day: date
    amount: Decimal  # signed
    name: str = "Фиктивна Компания ООД"
    iban: str | None = None
    ref: str = "INV-2026-001"


def accounts(seed: int = 7) -> tuple[str, str]:
    rng = random.Random(seed)
    return make_iban(rng), make_iban(rng)


def lines(seed: int = 7, count: int = 5) -> tuple[Decimal, list[Line]]:
    rng = random.Random(seed)
    other = make_iban(rng)
    opening = Decimal(rng.randint(100, 9000)) + Decimal(rng.randint(0, 99)) / 100
    out = []
    for n in range(count):
        cents = Decimal(rng.randint(1, 500_000)) / 100
        out.append(
            Line(
                date(2026, 11, 1) + timedelta(days=n * 3),
                cents if n % 2 == 0 else -cents,
                iban=other,
                ref=f"REF{n:04d}",
            )
        )
    return opening, out


def closing_of(opening: Decimal, rows: list[Line]) -> Decimal:
    return opening + sum((r.amount for r in rows), Decimal(0))


def _bal(code: str, amount: Decimal, day: date, cur: str) -> str:
    ind = "CRDT" if amount >= 0 else "DBIT"
    return (
        f"<Bal><Tp><CdOrPrtry><Cd>{code}</Cd></CdOrPrtry></Tp>"
        f'<Amt Ccy="{cur}">{abs(amount)}</Amt><CdtDbtInd>{ind}</CdtDbtInd>'
        f"<Dt><Dt>{day}</Dt></Dt></Bal>"
    )


def _entry(r: Line, cur: str, status: str = "<Sts><Cd>BOOK</Cd></Sts>") -> str:
    credit = r.amount >= 0
    party, acct = ("Dbtr", "DbtrAcct") if credit else ("Cdtr", "CdtrAcct")
    iban = f"<{acct}><Id><IBAN>{r.iban}</IBAN></Id></{acct}>" if r.iban else ""
    return (
        f'<Ntry><Amt Ccy="{cur}">{abs(r.amount)}</Amt>'
        f"<CdtDbtInd>{'CRDT' if credit else 'DBIT'}</CdtDbtInd>"
        f"{status}<BookgDt><Dt>{r.day}</Dt></BookgDt>"
        f"<ValDt><Dt>{r.day}</Dt></ValDt>"
        f"<NtryDtls><TxDtls><Refs><EndToEndId>{r.ref}</EndToEndId></Refs>"
        f"<RltdPties><{party}><Nm>{r.name}</Nm></{party}>{iban}</RltdPties>"
        f"</TxDtls></NtryDtls></Ntry>"
    )


def camt053(  # noqa: PLR0913
    opening: Decimal,
    rows: list[Line],
    iban: str | None = None,
    cur: str = "EUR",
    closing: Decimal | None = None,
    prolog: str = "",
) -> bytes:
    iban = iban or accounts()[0]
    closing = closing_of(opening, rows) if closing is None else closing
    first, last = date(2026, 11, 1), date(2026, 11, 30)
    body = (
        f'<?xml version="1.0" encoding="UTF-8"?>{prolog}<Document xmlns="{NS}"><BkToCstmrStmt>'
        f"<GrpHdr><MsgId>MSG1</MsgId><CreDtTm>2026-12-01T08:00:00</CreDtTm></GrpHdr>"
        f"<Stmt><Id>STMT-1</Id><Acct><Id><IBAN>{iban}</IBAN></Id><Ccy>{cur}</Ccy></Acct>"
        f"<FrToDt><FrDtTm>{first}T00:00:00</FrDtTm><ToDtTm>{last}T23:59:59</ToDtTm></FrToDt>"
        f"{_bal('OPBD', opening, first, cur)}{_bal('CLBD', closing, last, cur)}"
        f"{''.join(_entry(r, cur) for r in rows)}</Stmt></BkToCstmrStmt></Document>"
    )
    return body.encode("utf-8")


def camt052(  # noqa: PLR0913
    opening: Decimal,
    rows: list[Line],
    pending: list[Line] | None = None,
    iban: str | None = None,
    cur: str = "EUR",
    balances: tuple[str, ...] = ("OPBD", "CLBD", "ITBD"),
    legacy_status: bool = False,
) -> bytes:
    """An intraday report (``BkToCstmrAcctRpt/Rpt``) of the same day as ``camt053``: the booked
    ``rows`` and, apart from the balances, the ``pending`` entries (status PDNG)."""
    iban = iban or accounts()[0]
    closing = closing_of(opening, rows)
    day = date(2026, 11, 30)
    book = "<Sts>BOOK</Sts>" if legacy_status else "<Sts><Cd>BOOK</Cd></Sts>"
    pend = "<Sts>PDNG</Sts>" if legacy_status else "<Sts><Cd>PDNG</Cd></Sts>"
    values = {"OPBD": opening, "CLBD": closing, "ITBD": closing, "ITAV": closing}
    bals = "".join(_bal(code, values[code], day, cur) for code in balances)
    entries = "".join(_entry(r, cur, book) for r in rows)
    entries += "".join(_entry(r, cur, pend) for r in pending or [])
    ns = NS.replace("camt.053", "camt.052")
    body = (
        f'<?xml version="1.0" encoding="UTF-8"?><Document xmlns="{ns}"><BkToCstmrAcctRpt>'
        f"<GrpHdr><MsgId>MSG2</MsgId><CreDtTm>{day}T12:00:00</CreDtTm></GrpHdr>"
        f"<Rpt><Id>RPT-1</Id><Acct><Id><IBAN>{iban}</IBAN></Id><Ccy>{cur}</Ccy></Acct>"
        f"{bals}{entries}</Rpt></BkToCstmrAcctRpt></Document>"
    )
    return body.encode("utf-8")


def _comma(amount: Decimal) -> str:
    return f"{abs(amount):.2f}".replace(".", ",")


def mt940(  # noqa: PLR0913
    opening: Decimal,
    rows: list[Line],
    iban: str | None = None,
    cur: str = "EUR",
    closing: Decimal | None = None,
    structured: bool = True,
) -> bytes:
    iban = iban or accounts()[0]
    closing = closing_of(opening, rows) if closing is None else closing
    out = [":20:STMT20261130", f":25:{iban}/{cur}", ":28C:1/1"]
    out.append(f":60F:{'C' if opening >= 0 else 'D'}261101{cur}{_comma(opening)}")
    for r in rows:
        mark = "C" if r.amount >= 0 else "D"
        out.append(f":61:{r.day:%y%m%d}{r.day:%m%d}{mark}{_comma(r.amount)}NTRF{r.ref}//B{r.ref}")
        if structured:
            out.append(f":86:020?00TRANSFER?20{r.ref}?31{r.iban or ''}?32{r.name[:27]}?33")
        else:
            out.append(f":86:Payment {r.iban or ''} {r.ref}")
    out.append(f":62F:{'C' if closing >= 0 else 'D'}261130{cur}{_comma(closing)}")
    return ("\r\n".join(out) + "\r\n-").encode("utf-8")

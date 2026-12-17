"""What the printed form 2001 shows and what the golden cases promise, as data (M05).

``FIELD_ROWS`` ties each field of ``templates/form_2001_printout/standard.yaml`` to the stable
row code of the printed row (tax-engine ``form.yaml``); a test fails when the two lists drift
apart. The golden pointers are the JSON pointers of ``golden/BG/<year>/*.yaml`` ``expected``;
only those a printed row stands for are compared, the others (codes, rates, the payer's ЕИК)
are not on the form as such.
"""

from __future__ import annotations

from decimal import ROUND_DOWN, Decimal

# template field -> the stable code of the printed row
FIELD_ROWS: dict[str, str] = {
    "iv_total_base": "main.IV.total_base",
    "iv_reliefs_total": "main.IV.reliefs_total",
    "iv_taxable_base": "main.IV.taxable_base",
    "iv_tax_due": "main.IV.tax_due",
    "iv_tax_withheld": "main.IV.tax_withheld",
    "iv_tax_after_deductions": "main.IV.tax_after_deductions",
    "iv_to_pay": "main.IV.to_pay",
    "iv_to_pay_after_discount": "main.IV.to_pay_after_discount",
    "iv_to_refund": "main.IV.to_refund",
    "app1_total_income": "app1.total.taxable_income",
    "app1_tax_withheld": "app1.total.tax_withheld",
    "app3_income_25": "app3.II.c25.income",
    "app3_expenses_25": "app3.II.c25.expenses",
    "app3_taxable_total": "app3.total.income_before_contributions",
    "app3_tax_base": "app3.total.taxable",
    "app4_gross_rent": "app4.income[1].gross",
    "app4_taxable_total": "app4.total.taxable",
    "app10_children_allowed": "app10.children.allowed",
}

# the fields that are not amounts of a row
HEADER_FIELDS = ("tax_year", "currency", "rule_pack")

# Part IV fields every printout has, whatever the case
PART_IV = tuple(k for k, code in FIELD_ROWS.items() if code.startswith("main.IV."))

# golden pointer -> field, by what the case printed
GOLDEN_COMMON = {
    "/totalBase": "iv_total_base",
    "/taxableBase": "iv_taxable_base",
    "/tax/due": "iv_tax_due",
    "/reliefs/0/allowed": "iv_reliefs_total",  # each selected case has one relief
}
GOLDEN_FREELANCER = {
    "/incomes/0/statutoryExpenses": "app3_expenses_25",
    "/incomes/0/taxable": "app3_tax_base",
}
GOLDEN_RENT = {
    "/incomes/1/gross": "app4_gross_rent",
    "/incomes/1/taxable": "app4_taxable_total",
}


def whole_down(value: Decimal) -> Decimal:
    """Rows 11 and 12 of Part IV are cut down to whole units (form.yaml ``round: whole_down``)."""
    return value.to_integral_value(rounding=ROUND_DOWN)

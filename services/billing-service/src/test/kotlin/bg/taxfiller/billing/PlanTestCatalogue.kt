package bg.taxfiller.billing

// The made-up plans of the tests (V42): every plan must carry what a buyer is told, and any plan the trader's details.
// Several properties in one constant (Spring reads a text block of them). Fictional names, addresses and numbers only.

/** The made-up trader every catalogue of the tests needs. */
const val TEST_TRADER = """
taxfiller.billing.plans.trader.name=Example Trader Ltd
taxfiller.billing.plans.trader.address=1 Example Street, Exampleville
taxfiller.billing.plans.trader.registration-number=000000000
taxfiller.billing.plans.trader.email=plans@example.test
taxfiller.billing.plans.trader.phone=+359 2 000 0000
"""

/** What a buyer is told of `test-plan` (a plan for a term), without its price, currency, term and terms version. */
const val TEST_PLAN_TEXTS = """
taxfiller.billing.plans.catalogue.test-plan.type=term
taxfiller.billing.plans.catalogue.test-plan.renewal=ends
taxfiller.billing.plans.catalogue.test-plan.texts.bg.name=Примерен план
taxfiller.billing.plans.catalogue.test-plan.texts.bg.includes=Примерна услуга едно,Примерна услуга две
taxfiller.billing.plans.catalogue.test-plan.texts.bg.vat-statement=Крайна цена с включени ДДС и всички такси.
taxfiller.billing.plans.catalogue.test-plan.texts.bg.term-statement=Планът е за 300 дни и не се подновява автоматично.
taxfiller.billing.plans.catalogue.test-plan.texts.bg.terms=Примерни условия на плана.
taxfiller.billing.plans.catalogue.test-plan.texts.en.name=Example plan
taxfiller.billing.plans.catalogue.test-plan.texts.en.includes=Example service one,Example service two
taxfiller.billing.plans.catalogue.test-plan.texts.en.vat-statement=Final price, including VAT and all fees.
taxfiller.billing.plans.catalogue.test-plan.texts.en.term-statement=The plan lasts 300 days and does not renew automatically.
taxfiller.billing.plans.catalogue.test-plan.texts.en.terms=Example terms of the plan.
"""

/** `return-plan`: 12.00 EUR for one return. */
const val RETURN_PLAN = """
taxfiller.billing.plans.catalogue.return-plan.price=12.00
taxfiller.billing.plans.catalogue.return-plan.currency=EUR
taxfiller.billing.plans.catalogue.return-plan.term-days=365
taxfiller.billing.plans.catalogue.return-plan.terms-version=2026-12
taxfiller.billing.plans.catalogue.return-plan.type=one_return
taxfiller.billing.plans.catalogue.return-plan.renewal=ends
taxfiller.billing.plans.catalogue.return-plan.texts.bg.name=Примерен план за една декларация
taxfiller.billing.plans.catalogue.return-plan.texts.bg.includes=Една примерна декларация
taxfiller.billing.plans.catalogue.return-plan.texts.bg.vat-statement=Крайна цена с включени ДДС и всички такси.
taxfiller.billing.plans.catalogue.return-plan.texts.bg.term-statement=Планът е за една декларация и не се подновява.
taxfiller.billing.plans.catalogue.return-plan.texts.bg.terms=Примерни условия за една декларация.
taxfiller.billing.plans.catalogue.return-plan.texts.en.name=Example plan for one return
taxfiller.billing.plans.catalogue.return-plan.texts.en.includes=One example return
taxfiller.billing.plans.catalogue.return-plan.texts.en.vat-statement=Final price, including VAT and all fees.
taxfiller.billing.plans.catalogue.return-plan.texts.en.term-statement=The plan is for one return and does not renew.
taxfiller.billing.plans.catalogue.return-plan.texts.en.terms=Example terms for one return.
"""

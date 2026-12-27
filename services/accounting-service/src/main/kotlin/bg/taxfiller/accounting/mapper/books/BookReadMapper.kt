package bg.taxfiller.accounting.mapper.books

import bg.taxfiller.accounting.dto.books.AccountLedgerData
import bg.taxfiller.accounting.dto.books.AssetPlansData
import bg.taxfiller.accounting.dto.books.BookPeriodData
import bg.taxfiller.accounting.dto.books.BookPeriodViewData
import bg.taxfiller.accounting.dto.books.BookSnapshotData
import bg.taxfiller.accounting.dto.books.BookSnapshotList
import bg.taxfiller.accounting.dto.books.ChecklistItemData
import bg.taxfiller.accounting.dto.books.OpenItemsData
import bg.taxfiller.accounting.dto.books.PartnerItemsData
import bg.taxfiller.accounting.dto.books.TrialBalanceData
import bg.taxfiller.accounting.dto.books.YearDepreciationData
import bg.taxfiller.accounting.dto.books.YearFiguresData
import bg.taxfiller.accounting.mapper.RequestMapper
import bg.taxfiller.accounting.model.RecordTypes
import bg.taxfiller.accounting.model.RecordView
import bg.taxfiller.accounting.model.books.AccountLedger
import bg.taxfiller.accounting.model.books.AssetPlans
import bg.taxfiller.accounting.model.books.BookPeriod
import bg.taxfiller.accounting.model.books.BookPeriodView
import bg.taxfiller.accounting.model.books.BookSnapshot
import bg.taxfiller.accounting.model.books.BookTexts
import bg.taxfiller.accounting.model.books.OpenItems
import bg.taxfiller.accounting.model.books.TrialBalance
import bg.taxfiller.accounting.model.books.YearFigures
import bg.taxfiller.records.RecordEnvelope

/** Periods, balances and plans, model and wire. */
class BookReadMapper(
    private val requests: RequestMapper,
    private val bank: BankDtoMapper,
    private val texts: BookTexts,
) {
    fun period(view: RecordView<BookPeriod>): RecordEnvelope<BookPeriodData> {
        val record = view.record
        val steps = record.data.steps
        val month = record.data.month
        return requests.envelope(
            view,
            BookPeriodData(
                entityId = record.entityId,
                clientId = record.clientId,
                period = if (view.type == RecordTypes.BOOK_YEAR) month.year.toString() else month.toString(),
                checked = steps.checked,
                approved = steps.approved,
                closed = steps.closed,
                filed = steps.filed,
                reopenReason = steps.reopenReason,
                closes = steps.closes,
                confirmed = record.data.confirmed.sorted(),
            ),
        )
    }

    fun view(view: BookPeriodView): BookPeriodViewData =
        BookPeriodViewData(
            period(view.period),
            view.checklist.map { ChecklistItemData(texts.checklist(it.code), it.count, it.blocking) },
            balance(view.balance),
            view.snapshotRevision,
        )

    fun snapshots(list: List<BookSnapshot>): BookSnapshotList =
        BookSnapshotList(list.map { BookSnapshotData(it.revision, it.checksum, it.closedAt, it.closedBy, balance(it.balance)) })

    fun balance(balance: TrialBalance): TrialBalanceData =
        with(balance) { TrialBalanceData(from.toString(), to.toString(), currency, rows, opening, turnover, closing, balanced) }

    fun ledger(ledger: AccountLedger): AccountLedgerData =
        with(ledger) {
            AccountLedgerData(
                accountId = accountId,
                code = code,
                name = name,
                from = from.toString(),
                to = to.toString(),
                currency = currency,
                opening = opening,
                turnover = turnover,
                closing = closing,
                items = rows,
                nextCursor = nextCursor,
            )
        }

    fun openItems(items: OpenItems): OpenItemsData =
        OpenItemsData(
            items.asOf,
            items.currency,
            items.receivable,
            items.payable,
            items.partners.map { partner ->
                PartnerItemsData(
                    partner.partnerId,
                    partner.partnerName,
                    partner.total,
                    partner.bands,
                    partner.items.map { bank.item(it.item, it.days, it.band) },
                )
            },
        )

    fun year(figures: YearFigures): YearFiguresData =
        YearFiguresData(
            year = figures.year,
            currency = figures.currency,
            income = figures.income,
            expense = figures.expense,
            result = figures.result,
            resultCarried = figures.resultCarried,
            assets = figures.assets,
            liabilities = figures.liabilities,
            equity = figures.equity,
            tags = figures.tags,
            depreciation = with(figures.depreciation) { YearDepreciationData(accounting, tax, notChecked.map(texts::notChecked)) },
            accounts = figures.accounts,
        )

    fun plans(plans: AssetPlans): AssetPlansData =
        with(plans) { AssetPlansData(accounting, tax, monthly, booked, carrying, notChecked.map(texts::notChecked)) }
}

package bg.taxfiller.accounting.controller.books

import bg.taxfiller.accounting.dto.books.AccountLedgerData
import bg.taxfiller.accounting.dto.books.LedgerParams
import bg.taxfiller.accounting.dto.books.OpenItemsData
import bg.taxfiller.accounting.dto.books.TrialBalanceData
import bg.taxfiller.accounting.dto.books.YearFiguresData
import bg.taxfiller.accounting.mapper.RequestMapper
import bg.taxfiller.accounting.mapper.books.BookReadMapper
import bg.taxfiller.accounting.service.books.AskedSpan
import bg.taxfiller.accounting.service.books.BookReadService
import bg.taxfiller.accounting.service.books.LedgerPage
import bg.taxfiller.security.Principal
import bg.taxfiller.security.authz.Requires
import bg.taxfiller.security.authz.ResourceTypes
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.RestController
import java.util.UUID

/** What the posted entries add up to (`/v1/books`): trial balance, general ledger, open items, figures of a year. */
@RestController
@RequestMapping("/books")
class BookReadController(
    private val books: BookReadService,
    private val requests: RequestMapper,
    private val mapper: BookReadMapper,
) {
    /** Opening balances, turnover and closing balances of the months [from] to [to] (`YYYY-MM`). */
    @GetMapping("/trial-balance")
    @Requires("accounting.read", resource = ResourceTypes.ACTIVE_FIRM)
    fun trialBalance(
        principal: Principal,
        @RequestParam entityId: UUID,
        @RequestParam(required = false) from: String?,
        @RequestParam(required = false) to: String?,
    ): TrialBalanceData = mapper.balance(books.trialBalance(requests.caller(principal), entityId, AskedSpan(from, to)))

    /** Every line of one account in the months asked, with a running balance. */
    @GetMapping("/ledger")
    @Requires("accounting.read", resource = ResourceTypes.ACTIVE_FIRM)
    fun ledger(
        principal: Principal,
        @RequestParam accountId: UUID,
        params: LedgerParams,
    ): AccountLedgerData {
        val page = LedgerPage(AskedSpan(params.from, params.to), requests.limit(params.limit), params.cursor)
        return mapper.ledger(books.ledger(requests.caller(principal), accountId, page))
    }

    /** Receivables and payables that are not settled on a day (today when left out), by partner and age. */
    @GetMapping("/open-items")
    @Requires("accounting.read", resource = ResourceTypes.ACTIVE_FIRM)
    fun openItems(
        principal: Principal,
        @RequestParam entityId: UUID,
        @RequestParam(required = false) asOf: String?,
    ): OpenItemsData = mapper.openItems(books.openItems(requests.caller(principal), entityId, requests.day(asOf, "asOf")))

    /** Income, expense, result and the figures the corporate return starts from. */
    @GetMapping("/year-figures")
    @Requires("accounting.read", resource = ResourceTypes.ACTIVE_FIRM)
    fun yearFigures(
        principal: Principal,
        @RequestParam entityId: UUID,
        @RequestParam year: Int,
    ): YearFiguresData = mapper.year(books.yearFigures(requests.caller(principal), entityId, year))
}

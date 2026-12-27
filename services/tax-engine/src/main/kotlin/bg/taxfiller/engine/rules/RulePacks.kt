package bg.taxfiller.engine.rules

import bg.taxfiller.engine.rules.advancetax.AdvanceTaxPack
import bg.taxfiller.engine.rules.corporate.CorporatePack
import bg.taxfiller.engine.rules.payroll.PayrollPack
import bg.taxfiller.engine.rules.vat.VatPack
import bg.taxfiller.jurisdiction.CountryCode
import bg.taxfiller.jurisdiction.JurisdictionErrorCodes
import bg.taxfiller.jurisdiction.JurisdictionKey
import bg.taxfiller.jurisdiction.JurisdictionPack
import bg.taxfiller.jurisdiction.PackHeader
import bg.taxfiller.jurisdiction.PackScope
import bg.taxfiller.web.NotFoundException
import jakarta.annotation.PostConstruct
import org.slf4j.LoggerFactory
import org.springframework.core.io.support.PathMatchingResourcePatternResolver
import org.springframework.stereotype.Component
import java.util.concurrent.ConcurrentHashMap

private val log = LoggerFactory.getLogger(RulePacks::class.java)

/**
 * Rule packs are loaded once and never change while the service runs. Every pack is keyed by country and tax year
 * ([JurisdictionKey], CY02). The API names both (`/v1/{country}/{year}/...`, CY05; [key] checks the country); the
 * year-only methods mean the default country, as the deprecated `/v1/{year}/...` alias does.
 */
@Component
class RulePacks {
    private val cache = ConcurrentHashMap<JurisdictionKey, Interview>()
    private val packs = ConcurrentHashMap<JurisdictionKey, RulePack>()
    private val headers = ConcurrentHashMap<JurisdictionKey, PackHeader>()
    private val jurisdictionPacks = ConcurrentHashMap<JurisdictionKey, JurisdictionPack>()
    private val documentRules = ConcurrentHashMap<JurisdictionKey, DocumentRules>()
    private val checksums = ConcurrentHashMap<JurisdictionKey, String>()
    private val deadlinePacks = ConcurrentHashMap<JurisdictionKey, DeadlinePack>()
    private val carryOverMaps = ConcurrentHashMap<JurisdictionKey, CarryOverMap>()
    private val holidayCalendars = ConcurrentHashMap<JurisdictionKey, HolidayCalendar>()
    private val obligationPacks = ConcurrentHashMap<JurisdictionKey, ObligationPack>()
    private val paymentPacks = ConcurrentHashMap<JurisdictionKey, PaymentPack>()
    private val vatPacks = ConcurrentHashMap<JurisdictionKey, VatPack>()
    private val payrollPacks = ConcurrentHashMap<JurisdictionKey, PayrollPack>()
    private val corporatePacks = ConcurrentHashMap<JurisdictionKey, CorporatePack>()
    private val advanceTaxPacks = ConcurrentHashMap<JurisdictionKey, AdvanceTaxPack>()

    /** The countries that have at least one pack on the classpath, read once. */
    private val countries: Set<CountryCode> by lazy { keys().map { it.country }.toSet() }

    /**
     * The key of a jurisdiction named in a path (CY05). A malformed country or one without any pack is 404
     * `jurisdiction_not_supported`; a known country with a year that has no pack stays 404 `tax_year_not_supported`
     * (the loaders below), as the year-only API always answered.
     */
    fun key(
        country: String,
        year: Int,
    ): JurisdictionKey {
        val code = runCatching { CountryCode.of(country) }.getOrNull()
        if (code == null || code !in countries) throw NotFoundException(JurisdictionErrorCodes.NOT_SUPPORTED)
        return JurisdictionKey(code, year)
    }

    /** Whether the classpath has a pack for [key] (`rulepacks/<country>/<year>/`). */
    fun has(key: JurisdictionKey): Boolean = key in keySet

    private val keySet: Set<JurisdictionKey> by lazy { keys().toSet() }

    fun pack(year: Int): RulePack = pack(PackPaths.of(year))

    fun pack(key: JurisdictionKey): RulePack =
        packs.computeIfAbsent(key) {
            try {
                RulePack.load(it)
            } catch (_: IllegalArgumentException) {
                throw NotFoundException("tax_year_not_supported")
            }
        }

    /**
     * The header of a pack (`pack.yaml`, CY02), checked against its `questions.yaml`, which only a pack with the rules of a
     * month (TX26) does not have; a pack without a header fails like [pack].
     */
    fun header(key: JurisdictionKey): PackHeader =
        headers.computeIfAbsent(key) {
            if (!PackHeaders.exists(it)) throw NotFoundException("tax_year_not_supported")
            val header = PackHeaders.load(it)
            PackHeaders.requireFolder(header, it)
            if (header.scope == PackScope.FULL) PackHeaders.requireMatches(header, it, pack(it))
            header
        }

    /** Whether [key] has only the rules of a month (TX26): deadlines, VAT and payroll, but no annual return. */
    fun monthlyOnly(key: JurisdictionKey): Boolean = header(key).scope == PackScope.MONTHLY

    /**
     * The pack of [key] as a country adapter reads it (CY04): its header, checksum and files. Adapters read
     * `parameters.yaml`, `messages.yaml`, `form.yaml` and the like through it, never from the classpath themselves.
     */
    fun jurisdictionPack(key: JurisdictionKey): JurisdictionPack =
        jurisdictionPacks.computeIfAbsent(key) { ClasspathPack(header(it), checksum(it)) }

    /**
     * Every pack key on the classpath (`rulepacks/<country>/<year>/` with a `pack.yaml` or a `questions.yaml`: a folder
     * that lacks the first is found so that the start-up check can refuse it), in country and year order. Every classpath
     * root is searched (`classpath*:`, CY21): with `classpath:` only the first root holding `rulepacks/` was, so a pack in
     * another jar (a country's own module) was never found.
     */
    fun keys(): List<JurisdictionKey> =
        listOf(PackHeaders.FILE, "questions.yaml")
            .flatMap {
                PathMatchingResourcePatternResolver().getResources("classpath*:${PackPaths.ROOT}/*/*/$it").toList()
            }.mapNotNull { PackPaths.fromUrl(it.url.toString()) }
            .distinct()
            .sortedWith(compareBy({ it.country.value }, { it.taxYear }))

    /** SHA-256 of the pack's files (H02); a pack that does not exist fails like [pack]. */
    fun checksum(year: Int): String = checksum(PackPaths.of(year))

    fun checksum(key: JurisdictionKey): String {
        header(key)
        return checksums.computeIfAbsent(key) { PackChecksum.of(it) }
    }

    /**
     * The deadlines, obligations and penalties of a year (`deadlines.yaml`, AX11). A year without a pack is 404
     * `tax_year_not_supported`; a pack without the file is 404 `deadlines_not_defined` (work-service: no deadlines).
     */
    fun deadlines(year: Int): DeadlinePack = deadlines(PackPaths.of(year))

    fun deadlines(key: JurisdictionKey): DeadlinePack {
        header(key)
        if (!DeadlinePack.exists(key)) throw NotFoundException("deadlines_not_defined")
        return deadlinePacks.computeIfAbsent(key) {
            DeadlinePack.load(it).also { d ->
                require(d.currency == currency(it)) { "deadlines.yaml of $it says currency ${d.currency}" }
                require(HolidayCalendar.exists(it) || d.events.none { e -> e.term.workingDays != null }) {
                    "deadlines.yaml of $it counts working days without a ${HolidayCalendar.FILE}"
                }
            }
        }
    }

    /**
     * The working-day calendar of a pack (`holidays.yaml`, TX02), or null: then dates have no effective date and a term in
     * working days cannot be counted.
     */
    fun holidays(key: JurisdictionKey): HolidayCalendar? {
        if (!HolidayCalendar.exists(key)) return null
        return holidayCalendars.computeIfAbsent(key, HolidayCalendar::load)
    }

    /**
     * How the tax of a year's return is paid (`payment.yaml`, AF60), checked against the pack's `deadlines.yaml`. A year
     * without a pack is 404 `tax_year_not_supported`; a pack without the file is 404 `payment_not_defined`.
     */
    fun payment(key: JurisdictionKey): PaymentPack {
        header(key)
        if (!PaymentPack.exists(key)) throw NotFoundException("payment_not_defined")
        return paymentPacks.computeIfAbsent(key) {
            require(DeadlinePack.exists(it)) { "payment.yaml of $it needs the pack's deadlines.yaml" }
            PaymentPack.load(it).also { p -> p.validate(deadlines(it), it.taxYear) }
        }
    }

    /**
     * What a person files and pays (`obligations.yaml`, TX03), checked against the pack's `deadlines.yaml` and
     * `documents.yaml`. A year without a pack is 404 `tax_year_not_supported`; a pack without the file is 404
     * `obligations_not_defined`.
     */
    fun obligations(key: JurisdictionKey): ObligationPack {
        header(key)
        if (!ObligationPack.exists(key)) throw NotFoundException("obligations_not_defined")
        return obligationPacks.computeIfAbsent(key) {
            require(DeadlinePack.exists(it)) { "${ObligationPack.FILE} of $it needs the pack's deadlines.yaml" }
            val docTypes = if (monthlyOnly(it)) null else documents(it).documents.map { d -> d.docType }.toSet()
            ObligationPack.load(it).also { o -> ObligationChecks(o, deadlines(it), docTypes).run() }
        }
    }

    /**
     * The VAT rules of a year (`vat*.yaml`, TX10). A year without a pack is 404 `tax_year_not_supported`; a pack without
     * the files is 404 `vat_not_defined`.
     */
    fun vat(key: JurisdictionKey): VatPack {
        header(key)
        if (!VatPack.exists(key)) throw NotFoundException("vat_not_defined")
        return vatPacks.computeIfAbsent(key) {
            VatPack.load(it).also { v ->
                require(v.main.currency == currency(it)) { "vat.yaml of $it says currency ${v.main.currency}" }
            }
        }
    }

    /**
     * The payroll rules of a year (`payroll*.yaml`, TX11). A year without a pack is 404 `tax_year_not_supported`; a pack
     * without the files is 404 `payroll_not_defined`.
     */
    fun payroll(key: JurisdictionKey): PayrollPack {
        header(key)
        if (!PayrollPack.exists(key)) throw NotFoundException("payroll_not_defined")
        return payrollPacks.computeIfAbsent(key) {
            PayrollPack.load(it).also { p ->
                require(p.main.currency == currency(it)) { "payroll.yaml of $it says currency ${p.main.currency}" }
            }
        }
    }

    /**
     * The company tax rules of a year (`corporate*.yaml`, TX13), whose dates are rules of `deadlines.yaml`. A year without a pack
     * is 404 `tax_year_not_supported`; a pack without the files is 404 `corporate_not_defined`.
     */
    fun corporate(key: JurisdictionKey): CorporatePack {
        header(key)
        if (!CorporatePack.exists(key)) throw NotFoundException("corporate_not_defined")
        return corporatePacks.computeIfAbsent(key) {
            CorporatePack.load(it).also { c ->
                require(c.main.currency == currency(it)) { "corporate.yaml of $it says currency ${c.main.currency}" }
                requireDeadlines(CorporatePack.FILE, it, c.deadlineRules)
            }
        }
    }

    /**
     * The quarterly advance tax of a person (`advance-tax.yaml`, TX23), whose dates are a rule of `deadlines.yaml`. A year without a
     * pack is 404 `tax_year_not_supported`; a pack without the file is 404 `advance_tax_not_defined`.
     */
    fun advanceTax(key: JurisdictionKey): AdvanceTaxPack {
        header(key)
        if (!AdvanceTaxPack.exists(key)) throw NotFoundException("advance_tax_not_defined")
        return advanceTaxPacks.computeIfAbsent(key) {
            AdvanceTaxPack.load(it).also { a ->
                require(a.main.currency == currency(it)) { "${AdvanceTaxPack.FILE} of $it says currency ${a.main.currency}" }
                requireDeadlines(AdvanceTaxPack.FILE, it, setOf(a.main.deadline))
            }
        }
    }

    private fun requireDeadlines(
        file: String,
        key: JurisdictionKey,
        rules: Set<String>,
    ) {
        require(DeadlinePack.exists(key)) { "$file of $key needs the pack's deadlines.yaml" }
        val unknown = rules - deadlines(key).deadlines.map { it.key }.toSet()
        require(unknown.isEmpty()) { "$file of $key names unknown deadlines $unknown" }
    }

    /**
     * The carry-over map of a year (`carryover.yaml`, CY08): which answers of the year before may prefill this year's.
     * A year without a pack is 404 `tax_year_not_supported`; a pack without the file is 404 `carryover_not_defined`.
     */
    fun carryOver(key: JurisdictionKey): CarryOverMap {
        val questions = pack(key)
        if (!CarryOverMap.exists(key)) throw NotFoundException("carryover_not_defined")
        return carryOverMaps.computeIfAbsent(key) { CarryOverMap.load(it, questions) }
    }

    private fun currency(key: JurisdictionKey): String = header(key).currency.currencyCode

    fun interview(year: Int): Interview = interview(PackPaths.of(year))

    fun interview(key: JurisdictionKey): Interview = cache.computeIfAbsent(key) { Interview(pack(it), checksum(it)) }

    fun documents(year: Int): DocumentRules = documents(PackPaths.of(year))

    fun documents(key: JurisdictionKey): DocumentRules =
        documentRules.computeIfAbsent(key) {
            val questions = pack(it)
            if (RulePacks::class.java.getResource(it.file("documents.yaml")) == null) {
                throw NotFoundException("tax_year_not_supported")
            }
            DocumentRules.load(it, questions)
        }

    /**
     * Every rule pack on the classpath ([keys]) is loaded and checked at startup, header included, so a bad file stops the
     * service. A pack folder without `pack.yaml` is an error. The files only an adapter reads (parameters, messages, form)
     * are checked by the adapter at start (config/JurisdictionConfig). A pack with the rules of a month (TX26) has no
     * questions, documents or messages to check, and must not hold a `questions.yaml`.
     */
    @PostConstruct
    fun validateAtStart() {
        keys().forEach { validate(it) }
    }

    private fun validate(key: JurisdictionKey) {
        require(PackHeaders.exists(key)) { "rule pack $key has no ${PackHeaders.FILE}" }
        val header = header(key)
        if (header.scope == PackScope.FULL) validateReturn(key, header.languages) else requireNoReturn(key)
        validateMonths(key, header.languages)
        log.info("rule pack {} version {} ({}) checksum {}", key, header.version, header.scope.id, checksum(key))
    }

    /** What the annual return needs. */
    private fun validateReturn(
        key: JurisdictionKey,
        languages: List<String>,
    ) {
        interview(key)
        PackLanguages.require("documents.yaml of $key", languages, documents(key).texts())
        val messages = RulePacks::class.java.getResourceAsStream(key.file(PackUi.FILE))?.use { it.readBytes() }
        PackLanguages.require("${PackUi.FILE} of $key", languages, PackLanguages.messageTexts(messages))
        if (CarryOverMap.exists(key)) carryOver(key)
        PackVersions.validate(PackVersions.loadHistory(key) + pack(key))
    }

    private fun requireNoReturn(key: JurisdictionKey) =
        require(RulePacks::class.java.getResource(key.file("questions.yaml")) == null) {
            "rule pack $key says scope ${PackScope.MONTHLY.id} but has a questions.yaml"
        }

    /** What a month or a date needs: the calendar, the deadlines, VAT and payroll. Every file is optional. */
    private fun validateMonths(
        key: JurisdictionKey,
        languages: List<String>,
    ) {
        if (DeadlinePack.exists(key)) PackLanguages.require("deadlines.yaml of $key", languages, deadlines(key).texts())
        holidays(key)
        if (PaymentPack.exists(key)) PackLanguages.require("${PaymentPack.FILE} of $key", languages, payment(key).texts())
        if (ObligationPack.exists(key)) PackLanguages.require("${ObligationPack.FILE} of $key", languages, obligations(key).texts())
        if (VatPack.exists(key)) PackLanguages.require("${VatPack.FILE} of $key", languages, vat(key).texts())
        if (PayrollPack.exists(key)) PackLanguages.require("${PayrollPack.FILE} of $key", languages, payroll(key).texts())
        if (CorporatePack.exists(key)) PackLanguages.require("${CorporatePack.FILE} of $key", languages, corporate(key).texts())
        if (AdvanceTaxPack.exists(key)) PackLanguages.require("${AdvanceTaxPack.FILE} of $key", languages, advanceTax(key).texts())
    }
}

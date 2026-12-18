package bg.taxfiller.insights.service

import bg.taxfiller.insights.model.BadInputException
import bg.taxfiller.insights.model.CsvFormat
import bg.taxfiller.insights.model.FeatureFlags
import bg.taxfiller.insights.model.Report
import bg.taxfiller.insights.model.ReportName
import bg.taxfiller.insights.model.ReportQuery
import bg.taxfiller.insights.repository.ReportRepository
import bg.taxfiller.security.FirmClaims
import bg.taxfiller.security.Principal
import bg.taxfiller.security.authz.Permission
import bg.taxfiller.web.ForbiddenException
import bg.taxfiller.web.NotFoundException
import java.math.BigDecimal
import java.time.Clock
import java.time.LocalDate
import java.time.ZoneId
import java.time.format.DateTimeParseException
import java.time.temporal.ChronoUnit
import java.util.UUID

/** The report and planner product defaults: the time zone of "today" and the working hours of a day (capacity). */
data class ReportSettings(
    val zone: ZoneId,
    val hoursPerDay: BigDecimal,
)

/** The raw filters of `GET /v1/reports/{name}`, checked here (bad ones are 400). */
data class ReportParams(
    val from: String?,
    val to: String?,
    val client: String?,
    val member: String?,
)

/**
 * `GET /v1/reports/{name}` (`report.read`, firm from the token `ws`): builds the caller's query (period, filters,
 * access) and runs the named report in a firm transaction. The AML report also needs `aml.read`, the money reports
 * `invoice.read` (decided by the guard and recorded; else 403 `permission_missing`); their amounts are read from
 * billing-service with the caller's token ([MoneyReports]), and a report whose amounts it could not read answers with
 * `partial` `[amounts]`. The period defaults to the start
 * of this month until today, may span at most 366 days (`period_too_long`) and must not end before it starts
 * (`invalid_period`).
 */
class ReportService(
    private val reports: ReportRepository,
    private val transactions: FirmTransactions,
    private val permissions: FirmPermissions,
    private val builder: ReportBuilder,
    private val money: MoneyReports,
    private val settings: ReportSettings,
    private val clock: Clock,
) {
    fun report(
        principal: Principal,
        name: String,
        params: ReportParams,
    ): Report {
        val report = ReportName.of(name) ?: throw NotFoundException()
        val firm = firmOf(principal)
        report.flag?.let { if (!permissions.enabled(principal, it)) throw NotFoundException() }
        SECOND_PERMISSION[report]?.let { if (!permissions.decide(principal, it)) throw ForbiddenException(PERMISSION_MISSING) }
        val query = ownRowsOnly(principal, report, queryOf(principal, firm, params))
        val built = if (report.hasAmounts) money.build(report, query) else transactions.inFirm(firm) { builder.build(report, query) }
        return built.copy(asOf = transactions.inFirm(firm) { reports.lastEventAt(firm) } ?: clock.instant())
    }

    /**
     * AF36: the same report for the CSV export. The export is behind the flag `firm.reports` as a whole (404 while it is off
     * for the firm), whatever report is asked for; access, period and filters are those of [report]. [delimiter] is
     * `semicolon` (default, what Bulgarian Excel opens) or `comma`; [decimal] is `point` (default) or `comma`, which
     * needs the semicolon (400 `invalid_delimiter`, `invalid_decimal`).
     */
    fun export(
        principal: Principal,
        name: String,
        params: ReportParams,
        delimiter: String?,
        decimal: String?,
    ): Pair<Report, CsvFormat> {
        val format = formatOf(delimiter, decimal)
        ReportName.of(name) ?: throw NotFoundException()
        if (!permissions.enabled(principal, FeatureFlags.REPORTS)) throw NotFoundException()
        return report(principal, name, params) to format
    }

    private fun formatOf(
        delimiter: String?,
        decimal: String?,
    ): CsvFormat {
        val separator =
            when (delimiter?.trim()?.lowercase()) {
                null, "", "semicolon" -> ';'
                "comma" -> ','
                else -> throw BadInputException("invalid_delimiter")
            }
        val commaDecimal =
            when (decimal?.trim()?.lowercase()) {
                null, "", "point" -> false
                "comma" -> true
                else -> throw BadInputException("invalid_decimal")
            }
        if (commaDecimal && separator == ',') throw BadInputException("invalid_decimal")
        return CsvFormat(separator, commaDecimal)
    }

    /**
     * AF26: reports that name members show a role holding `firm.manage` (a partner) everyone, anyone else only their own
     * rows: the member filter is narrowed to the caller, and asking for another member is 403 `permission_missing`.
     */
    private fun ownRowsOnly(
        principal: Principal,
        report: ReportName,
        query: ReportQuery,
    ): ReportQuery {
        if (!report.byMember || permissions.decide(principal, Permission.FIRM_MANAGE)) return query
        if (query.member != null && query.member != principal.subject) throw ForbiddenException(PERMISSION_MISSING)
        return query.copy(member = principal.subject)
    }

    private fun queryOf(
        principal: Principal,
        firm: UUID,
        params: ReportParams,
    ): ReportQuery {
        val today = LocalDate.now(clock.withZone(settings.zone))
        val from = dateOf(params.from) ?: today.withDayOfMonth(1)
        val to = dateOf(params.to) ?: today
        if (to.isBefore(from)) throw BadInputException("invalid_period")
        if (ChronoUnit.DAYS.between(from, to) >= MAX_DAYS) throw BadInputException("period_too_long")
        return ReportQuery(
            firm,
            principal.subject,
            permissions.roleHolds(principal, Permission.CLIENT_RESTRICTED_READ),
            from,
            to,
            today,
            uuidOf(params.client, "invalid_client")?.let(UUID::fromString),
            uuidOf(params.member, "invalid_member"),
            settings.zone,
        )
    }

    private fun dateOf(text: String?): LocalDate? {
        if (text.isNullOrBlank()) return null
        return try {
            LocalDate.parse(text.trim())
        } catch (_: DateTimeParseException) {
            throw BadInputException("invalid_period")
        }
    }

    private companion object {
        const val PERMISSION_MISSING = "permission_missing"
        const val MAX_DAYS = 366L

        val SECOND_PERMISSION =
            mapOf(
                ReportName.AML to Permission.AML_READ,
                ReportName.AGING to Permission.INVOICE_READ,
                ReportName.REVENUE to Permission.INVOICE_READ,
                ReportName.REVENUE_BY_CLIENT to Permission.INVOICE_READ,
                ReportName.PROFITABILITY to Permission.INVOICE_READ,
            )
    }
}

/** The firm of the token (`ws` with `ws_roles`); a token without one (or not a firm id) gets 404, as if the route did not exist. */
internal fun firmOf(principal: Principal): UUID = FirmClaims.firmOrNull(principal) ?: throw NotFoundException()

/** A UUID filter as its canonical text, null when not given; anything else is 400 with [code]. */
internal fun uuidOf(
    text: String?,
    code: String,
): String? {
    if (text.isNullOrBlank()) return null
    return runCatching { UUID.fromString(text.trim()).toString() }.getOrNull() ?: throw BadInputException(code)
}

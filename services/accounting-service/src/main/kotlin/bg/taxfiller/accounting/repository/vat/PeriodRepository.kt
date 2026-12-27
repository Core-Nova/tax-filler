package bg.taxfiller.accounting.repository.vat

import bg.taxfiller.accounting.repository.JdbcMonthRepository
import bg.taxfiller.accounting.repository.MonthStore
import org.springframework.jdbc.core.simple.JdbcClient

/** The VAT months: one per client entity and month. */
interface PeriodStore : MonthStore

class JdbcPeriodRepository(
    jdbc: JdbcClient,
) : JdbcMonthRepository(jdbc, "vat_period"),
    PeriodStore

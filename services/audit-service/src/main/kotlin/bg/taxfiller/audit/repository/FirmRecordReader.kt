package bg.taxfiller.audit.repository

import org.springframework.jdbc.core.simple.JdbcClient
import java.time.LocalDate
import java.util.UUID

/** How many records of a firm, or of one client group of it, the trail holds, and the day of the newest. */
data class FirmRecordCount(
    val records: Long,
    val newest: LocalDate?,
)

/** V48: what the trail keeps of a deleted firm or client group, as a count. */
fun interface FirmRecordReader {
    fun count(
        firmId: UUID,
        clientId: UUID?,
    ): FirmRecordCount
}

class JdbcFirmRecordRepository(
    private val jdbc: JdbcClient,
) : FirmRecordReader {
    override fun count(
        firmId: UUID,
        clientId: UUID?,
    ): FirmRecordCount {
        val ofClient = if (clientId == null) "" else " and client_id = ?"
        return jdbc
            .sql("select count(*) as records, max(day) as newest from decision_record where firm_id = ?$ofClient")
            .params(listOfNotNull(firmId, clientId).map { it.toString() })
            .query { rs, _ -> FirmRecordCount(rs.getLong("records"), rs.getObject("newest", LocalDate::class.java)) }
            .single()
    }
}

package bg.taxfiller.records

import org.springframework.jdbc.core.simple.JdbcClient
import java.util.UUID

/**
 * Binds the firm of the current transaction for row-level security ([RecordsSchema.rowLevelSecurity]). Call it first
 * in every transaction that touches firm-owned rows; the setting ends with the transaction, so a pooled connection
 * never carries one firm into the next request. Outside a transaction it binds nothing that lasts.
 */
class FirmScope(
    private val jdbc: JdbcClient,
) {
    fun bind(firmId: UUID) {
        jdbc
            .sql("select set_config('$SETTING', ?, true)")
            .param(firmId.toString())
            .query(String::class.java)
            .single()
    }

    companion object {
        const val SETTING = "app.firm_id"
    }
}

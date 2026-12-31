package bg.taxfiller.practice.repository

import bg.taxfiller.practice.model.FirmLegalDetails
import org.springframework.jdbc.core.simple.JdbcClient
import java.sql.ResultSet
import java.sql.Timestamp
import java.time.Instant
import java.util.UUID

/** `firm_legal_details`: one row per firm, read and written in a transaction bound to that firm. */
interface LegalDetailsStore {
    /** The firm's details, or [FirmLegalDetails.NONE] when it set nothing. */
    fun find(firmId: UUID): FirmLegalDetails

    /** Replaces every value when the stored version is still [expected]; null when another save came first. */
    fun save(
        firmId: UUID,
        details: FirmLegalDetails,
        expected: Int,
        at: Instant,
        by: String,
    ): FirmLegalDetails?
}

class JdbcLegalDetailsStore(
    private val jdbc: JdbcClient,
) : LegalDetailsStore {
    override fun find(firmId: UUID): FirmLegalDetails =
        jdbc
            .sql(
                "select name, seat, address, phone, email, register_entry, vat_registered, vat_number, version, updated_at " +
                    "from firm_legal_details where firm_id = ?",
            ).param(firmId)
            .query { rs, _ -> row(rs) }
            .optional()
            .orElse(FirmLegalDetails.NONE)

    override fun save(
        firmId: UUID,
        details: FirmLegalDetails,
        expected: Int,
        at: Instant,
        by: String,
    ): FirmLegalDetails? {
        val changed =
            jdbc
                .sql(
                    "insert into firm_legal_details as d (firm_id, name, seat, address, phone, email, register_entry, vat_registered, " +
                        "vat_number, updated_at, updated_by) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) " +
                        "on conflict (firm_id) do update set name = excluded.name, seat = excluded.seat, address = excluded.address, " +
                        "phone = excluded.phone, email = excluded.email, register_entry = excluded.register_entry, " +
                        "vat_registered = excluded.vat_registered, vat_number = excluded.vat_number, version = d.version + 1, " +
                        "updated_at = excluded.updated_at, updated_by = excluded.updated_by where d.version = ?",
                ).params(
                    firmId,
                    details.name,
                    details.seat,
                    details.address,
                    details.phone,
                    details.email,
                    details.registerEntry,
                    details.vatRegistered,
                    details.vatNumber,
                    Timestamp.from(at),
                    by,
                    expected,
                ).update()
        return if (changed == 0) null else find(firmId)
    }

    private fun row(rs: ResultSet): FirmLegalDetails =
        FirmLegalDetails(
            name = rs.getString("name"),
            seat = rs.getString("seat"),
            address = rs.getString("address"),
            phone = rs.getString("phone"),
            email = rs.getString("email"),
            registerEntry = rs.getString("register_entry"),
            vatRegistered = rs.getObject("vat_registered") as Boolean?,
            vatNumber = rs.getString("vat_number"),
            version = rs.getInt("version"),
            updatedAt = rs.getTimestamp("updated_at").toInstant(),
        )
}

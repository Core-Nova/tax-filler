package bg.taxfiller.practice.repository

import org.springframework.jdbc.core.simple.JdbcClient
import java.sql.Timestamp
import java.time.Instant
import java.util.UUID

/** What a portal contact typed and confirmed when accepting a power of attorney (AF59), and the text it applied to. */
data class PoaAcceptanceRow(
    val firmId: UUID,
    val poaId: UUID,
    val signerId: String,
    val signerName: String,
    val contentHash: String,
    val ipHash: String?,
    val acceptedAt: Instant,
)

/** The client group's portal contacts who may sign (AF59): account ids of active accesses with the right `sign`. */
fun interface PortalSigners {
    fun signers(
        firmId: UUID,
        clientId: UUID,
    ): List<String>
}

/** AF56: the contact behind a portal account in a client group: of its active access for that account, or null. */
fun interface PortalContacts {
    fun contactOf(
        firmId: UUID,
        clientId: UUID,
        accountId: String,
    ): UUID?
}

/** `poa_acceptance`; in a transaction bound to the firm. */
interface PoaAcceptances {
    fun add(row: PoaAcceptanceRow)

    fun of(poaId: UUID): PoaAcceptanceRow?
}

class JdbcPortalSigners(
    private val jdbc: JdbcClient,
) : PortalSigners,
    PortalContacts,
    PoaAcceptances {
    override fun signers(
        firmId: UUID,
        clientId: UUID,
    ): List<String> =
        jdbc
            .sql(
                "select distinct data ->> 'accountId' as account from client_portal_access where firm_id = ? and client_id = ? " +
                    "and status = 'active' and data ->> 'accountId' is not null and (data -> 'rights') @> '[\"sign\"]'::jsonb order by account",
            ).params(firmId, clientId)
            .query(String::class.java)
            .list()

    override fun contactOf(
        firmId: UUID,
        clientId: UUID,
        accountId: String,
    ): UUID? =
        jdbc
            .sql(
                "select data ->> 'contactId' from client_portal_access where firm_id = ? and client_id = ? and status = 'active' " +
                    "and data ->> 'accountId' = ? order by created_at limit 1",
            ).params(firmId, clientId, accountId)
            .query(String::class.java)
            .optional()
            .map(UUID::fromString)
            .orElse(null)

    override fun add(row: PoaAcceptanceRow) {
        jdbc
            .sql(
                "insert into poa_acceptance (firm_id, poa_id, signer_id, signer_name, consent, content_hash, ip_hash, accepted_at) " +
                    "values (?, ?, ?, ?, true, ?, ?, ?)",
            ).params(row.firmId, row.poaId, row.signerId, row.signerName, row.contentHash, row.ipHash, Timestamp.from(row.acceptedAt))
            .update()
    }

    override fun of(poaId: UUID): PoaAcceptanceRow? =
        jdbc
            .sql("select firm_id, poa_id, signer_id, signer_name, content_hash, ip_hash, accepted_at from poa_acceptance where poa_id = ?")
            .param(poaId)
            .query { rs, _ ->
                PoaAcceptanceRow(
                    rs.getObject("firm_id", UUID::class.java),
                    rs.getObject("poa_id", UUID::class.java),
                    rs.getString("signer_id"),
                    rs.getString("signer_name"),
                    rs.getString("content_hash"),
                    rs.getString("ip_hash"),
                    rs.getTimestamp("accepted_at").toInstant(),
                )
            }.optional()
            .orElse(null)
}

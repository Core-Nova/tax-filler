package bg.taxfiller.practice.repository

import bg.taxfiller.practice.model.PoaApproval
import bg.taxfiller.practice.model.PoaText
import org.springframework.jdbc.core.simple.JdbcClient
import java.sql.ResultSet
import java.sql.Timestamp
import java.util.UUID

/** `poa_approval` (V45), written once per approval and never changed; in a transaction bound to the firm. */
interface PoaApprovals {
    fun add(approval: PoaApproval)

    /** The last approval of the power of attorney, or null. */
    fun latest(poaId: UUID): PoaApproval?
}

class JdbcPoaApprovals(
    private val jdbc: JdbcClient,
) : PoaApprovals {
    override fun add(approval: PoaApproval) {
        jdbc
            .sql(
                "insert into poa_approval (id, firm_id, poa_id, signer_id, signer_name, text_version, text_bg, text_en, content_hash, " +
                    "facts_hash, ip_hash, approved_at) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
            ).params(
                approval.id,
                approval.firmId,
                approval.poaId,
                approval.signerId,
                approval.signerName,
                approval.text.version,
                approval.text.bg,
                approval.text.en,
                approval.contentHash,
                approval.factsHash,
                approval.ipHash,
                Timestamp.from(approval.approvedAt),
            ).update()
    }

    override fun latest(poaId: UUID): PoaApproval? =
        jdbc
            .sql(
                "select id, firm_id, poa_id, signer_id, signer_name, text_version, text_bg, text_en, content_hash, facts_hash, ip_hash, " +
                    "approved_at from poa_approval where poa_id = ? order by approved_at desc, id limit 1",
            ).param(poaId)
            .query { rs, _ -> row(rs) }
            .optional()
            .orElse(null)

    private fun row(rs: ResultSet): PoaApproval =
        PoaApproval(
            id = rs.getObject("id", UUID::class.java),
            firmId = rs.getObject("firm_id", UUID::class.java),
            poaId = rs.getObject("poa_id", UUID::class.java),
            signerId = rs.getString("signer_id"),
            signerName = rs.getString("signer_name"),
            text = PoaText(rs.getString("text_version"), rs.getString("text_bg"), rs.getString("text_en")),
            contentHash = rs.getString("content_hash"),
            factsHash = rs.getString("facts_hash"),
            ipHash = rs.getString("ip_hash"),
            approvedAt = rs.getTimestamp("approved_at").toInstant(),
        )
}

package bg.taxfiller.identity.repository

import bg.taxfiller.identity.entity.LinkedAccountEntity
import bg.taxfiller.identity.model.ExternalLink
import bg.taxfiller.identity.model.ExternalProvider
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.stereotype.Repository
import java.sql.ResultSet
import java.sql.Timestamp
import java.time.Instant
import java.util.UUID

/** Links between accounts and outside accounts (`external_identity`, V13): account, provider, the provider's subject id, time. */
@Repository
class ExternalIdentityRepository(
    private val jdbc: JdbcClient,
) {
    /** The account linked to this outside subject, or null. */
    fun accountOf(
        provider: ExternalProvider,
        subject: String,
    ): UUID? =
        jdbc
            .sql("select user_id from external_identity where provider = ? and subject = ?")
            .params(provider.wire, subject)
            .query(UUID::class.java)
            .optional()
            .orElse(null)

    fun linksOf(userId: UUID): List<ExternalLink> =
        jdbc
            .sql("select user_id, provider, linked_at from external_identity where user_id = ? order by provider")
            .param(userId)
            .query { rs: ResultSet, _: Int -> link(rs) }
            .list()

    /** The person's links with the provider's own id, only for the export of their data (V49). */
    fun linkedAccountsOf(userId: UUID): List<LinkedAccountEntity> =
        jdbc
            .sql("select provider, subject, linked_at from external_identity where user_id = ? order by provider")
            .param(userId)
            .query { rs: ResultSet, _: Int ->
                LinkedAccountEntity(rs.getString("provider"), rs.getString("subject"), rs.getTimestamp("linked_at").toInstant())
            }.list()

    /** Writes the link; false when the subject or the account already has one (the unique keys decide, so a race links once). */
    fun link(
        userId: UUID,
        provider: ExternalProvider,
        subject: String,
        at: Instant,
    ): Boolean =
        // on conflict, not a caught DuplicateKeyException: a failed insert would end the surrounding PostgreSQL transaction
        jdbc
            .sql("insert into external_identity (user_id, provider, subject, linked_at) values (?, ?, ?, ?) on conflict do nothing")
            .params(userId, provider.wire, subject, Timestamp.from(at))
            .update() == 1

    /** True when a link was removed. */
    fun unlink(
        userId: UUID,
        provider: ExternalProvider,
    ): Boolean =
        jdbc
            .sql("delete from external_identity where user_id = ? and provider = ?")
            .params(userId, provider.wire)
            .update() == 1

    private fun link(rs: ResultSet) =
        ExternalLink(
            userId = rs.getObject("user_id", UUID::class.java),
            provider = ExternalProvider.entries.first { it.wire == rs.getString("provider") },
            linkedAt = rs.getTimestamp("linked_at").toInstant(),
        )
}

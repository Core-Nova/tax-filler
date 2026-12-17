package bg.taxfiller.identity.repository

import bg.taxfiller.identity.entity.ManagedClientEntity
import bg.taxfiller.identity.entity.NewManagedClientEntity
import bg.taxfiller.identity.model.WorkspaceRole
import bg.taxfiller.identity.model.WorkspaceSeat
import org.springframework.jdbc.core.simple.JdbcClient
import java.sql.ResultSet
import java.time.Instant
import java.util.UUID

/** The managed clients of a workspace (AC06, tables `taxpayer` kind `managed` and `managed_client`, V22). */
interface ManagedClientRepository {
    /** The person's seat in a solo workspace (`workspace_member`), or null: not a member (a firm's workspace has none). */
    fun seatOf(
        workspaceId: UUID,
        userId: UUID,
    ): WorkspaceSeat?

    /** Writes the managed taxpayer (in the workspace's custody) and its client row in the caller's transaction. */
    fun insert(client: NewManagedClientEntity)

    /** The workspace's clients, oldest first (claimed ones included: the workspace keeps its label). */
    fun listOf(workspaceId: UUID): List<ManagedClientEntity>

    /** One client of [workspaceId], or null when [taxpayerId] is not one of its clients. */
    fun find(
        workspaceId: UUID,
        taxpayerId: UUID,
    ): ManagedClientEntity?

    /** The client row of [taxpayerId] whatever its workspace, locked for a claim; null when there is none. */
    fun lockForClaim(taxpayerId: UUID): ManagedClientEntity?

    /** Sets or clears `archived_at` of a managed taxpayer that is not claimed; false when nothing changed. */
    fun setArchived(
        taxpayerId: UUID,
        at: Instant?,
    ): Boolean

    /** Stores a new contact address (encrypted, and its hash) and when the claim link went out. */
    fun setContact(
        taxpayerId: UUID,
        emailCipher: String,
        emailHash: String,
        invitedAt: Instant,
    )

    /**
     * The claim: the taxpayer becomes the new account's own (`self`, owner = its id, out of the workspace's custody) and
     * the client row keeps only the workspace's label, with [at] as `claimed_at`. The account row must exist already.
     */
    fun markClaimed(
        taxpayerId: UUID,
        at: Instant,
    )

    /** The owner of a solo workspace (the grantee of a claim's grant), or null. */
    fun ownerOf(workspaceId: UUID): UUID?

    /** How many managed taxpayers, never claimed, the person's own workspace holds (archived ones included). */
    fun unclaimedInOwnWorkspace(ownerId: UUID): Int
}

/** [ManagedClientRepository] on PostgreSQL. */
class JdbcManagedClientRepository(
    private val jdbc: JdbcClient,
) : ManagedClientRepository {
    override fun seatOf(
        workspaceId: UUID,
        userId: UUID,
    ): WorkspaceSeat? =
        jdbc
            .sql(
                "select m.role from workspace_member m join workspace w on w.id = m.workspace_id " +
                    "where m.workspace_id = ? and m.user_id = ? and w.kind = 'solo'",
            ).params(workspaceId, userId)
            .query(String::class.java)
            .optional()
            .orElse(null)
            ?.let { WorkspaceRole.of(it) }
            ?.let { WorkspaceSeat(workspaceId, it) }

    override fun insert(client: NewManagedClientEntity) {
        jdbc
            .sql("insert into taxpayer (id, kind, workspace_id, created_at) values (?, 'managed', ?, ?)")
            .params(client.taxpayerId, client.workspaceId, pgTime(client.createdAt))
            .update()
        jdbc
            .sql(
                """
                insert into managed_client (taxpayer_id, workspace_id, display_name_cipher, email_cipher, email_hash, created_by, created_at)
                values (?, ?, ?, ?, ?, ?, ?)
                """.trimIndent(),
            ).params(
                client.taxpayerId,
                client.workspaceId,
                client.displayNameCipher,
                client.emailCipher,
                client.emailHash,
                client.createdBy,
                pgTime(client.createdAt),
            ).update()
    }

    override fun listOf(workspaceId: UUID): List<ManagedClientEntity> =
        jdbc
            .sql("$SELECT where c.workspace_id = ? order by c.created_at, c.taxpayer_id")
            .param(workspaceId)
            .query { rs: ResultSet, _: Int -> map(rs) }
            .list()

    override fun find(
        workspaceId: UUID,
        taxpayerId: UUID,
    ): ManagedClientEntity? =
        jdbc
            .sql("$SELECT where c.workspace_id = ? and c.taxpayer_id = ?")
            .params(workspaceId, taxpayerId)
            .query { rs: ResultSet, _: Int -> map(rs) }
            .optional()
            .orElse(null)

    override fun lockForClaim(taxpayerId: UUID): ManagedClientEntity? =
        jdbc
            .sql("$SELECT where c.taxpayer_id = ? for update of c, t")
            .param(taxpayerId)
            .query { rs: ResultSet, _: Int -> map(rs) }
            .optional()
            .orElse(null)

    override fun setArchived(
        taxpayerId: UUID,
        at: Instant?,
    ): Boolean =
        jdbc
            .sql(
                "update taxpayer set archived_at = ? where id = ? and kind = 'managed' and claimed_by_user_id is null " +
                    "and (archived_at is null) = ?",
            ).params(at?.let { pgTime(it) }, taxpayerId, at != null)
            .update() == 1

    override fun setContact(
        taxpayerId: UUID,
        emailCipher: String,
        emailHash: String,
        invitedAt: Instant,
    ) {
        jdbc
            .sql("update managed_client set email_cipher = ?, email_hash = ?, invited_at = ? where taxpayer_id = ?")
            .params(emailCipher, emailHash, pgTime(invitedAt), taxpayerId)
            .update()
    }

    override fun markClaimed(
        taxpayerId: UUID,
        at: Instant,
    ) {
        jdbc
            .sql(
                "update taxpayer set kind = 'self', owner_user_id = id, workspace_id = null, claimed_by_user_id = null, " +
                    "archived_at = null where id = ? and kind = 'managed'",
            ).param(taxpayerId)
            .update()
        jdbc
            .sql("update managed_client set claimed_at = ?, email_cipher = null, email_hash = null where taxpayer_id = ?")
            .params(pgTime(at), taxpayerId)
            .update()
    }

    override fun ownerOf(workspaceId: UUID): UUID? =
        jdbc
            .sql("select user_id from workspace_member where workspace_id = ? and role = 'owner'")
            .param(workspaceId)
            .query(UUID::class.java)
            .optional()
            .orElse(null)

    override fun unclaimedInOwnWorkspace(ownerId: UUID): Int =
        jdbc
            .sql(
                "select count(*) from taxpayer t join workspace_member m on m.workspace_id = t.workspace_id " +
                    "where m.user_id = ? and m.role = 'owner' and t.kind = 'managed'",
            ).param(ownerId)
            .query(Int::class.java)
            .single()

    private fun map(rs: ResultSet): ManagedClientEntity =
        ManagedClientEntity(
            taxpayerId = rs.getObject("taxpayer_id", UUID::class.java),
            workspaceId = rs.getObject("workspace_id", UUID::class.java),
            displayNameCipher = rs.getString("display_name_cipher"),
            emailCipher = rs.getString("email_cipher"),
            emailHash = rs.getString("email_hash"),
            createdAt = rs.pgInstant("created_at")!!,
            invitedAt = rs.pgInstant("invited_at"),
            claimedAt = rs.pgInstant("claimed_at"),
            archivedAt = rs.pgInstant("archived_at"),
        )

    private companion object {
        val SELECT =
            """
            select c.taxpayer_id, c.workspace_id, c.display_name_cipher, c.email_cipher, c.email_hash, c.created_at,
                   c.invited_at, c.claimed_at, t.archived_at
              from managed_client c
              join taxpayer t on t.id = c.taxpayer_id
            """.trimIndent()
    }
}

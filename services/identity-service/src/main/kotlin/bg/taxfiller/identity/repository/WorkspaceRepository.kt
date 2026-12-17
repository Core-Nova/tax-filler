package bg.taxfiller.identity.repository

import bg.taxfiller.identity.model.MyWorkspace
import bg.taxfiller.identity.model.WorkspaceKind
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.stereotype.Repository
import java.sql.ResultSet
import java.util.UUID

/**
 * Workspaces (AC03, tables `workspace` and `workspace_member`, V20). A firm's workspace has the firm's id and is written
 * with the firm ([FirmRepository.insert] runs [FIRM_SQL]); its members are the firm's active memberships. An own (solo)
 * workspace follows the account tier: [ENSURE_OWN_SQL] runs after every tier recomputation
 * ([AdminUserRepository.replaceRoles]) and is kept when the account goes back to personal.
 */
@Repository
class WorkspaceRepository(
    private val jdbc: JdbcClient,
) {
    /** The person's own workspace (owner) and the firms in which they are an active member, own one first. */
    fun listOf(userId: UUID): List<MyWorkspace> =
        jdbc
            .sql("$MINE order by sort_order, name, id")
            .params(userId, userId)
            .query { rs: ResultSet, _: Int -> map(rs) }
            .list()

    /** One of [listOf], or null when the person is not a member of [workspaceId] (or it does not exist). */
    fun findOf(
        userId: UUID,
        workspaceId: UUID,
    ): MyWorkspace? =
        jdbc
            .sql("select * from ($MINE) mine where id = ?")
            .params(userId, userId, workspaceId)
            .query { rs: ResultSet, _: Int -> map(rs) }
            .optional()
            .orElse(null)

    /** The id of the person's own workspace, or null (never on the accountant tier). */
    fun ownOf(userId: UUID): UUID? =
        jdbc
            .sql("select workspace_id from workspace_member where user_id = ? and role = 'owner'")
            .param(userId)
            .query(UUID::class.java)
            .optional()
            .orElse(null)

    private fun map(rs: ResultSet): MyWorkspace =
        MyWorkspace(
            id = rs.getObject("id", UUID::class.java),
            kind = WorkspaceKind.of(rs.getString("kind")),
            name = rs.getString("name"),
            roles = PgArrays.readText(rs, "roles"),
            createdAt = rs.pgInstant("created_at")!!,
            active = false,
        )

    companion object {
        /** Own workspace (parameter 1: the account) and active firm memberships (parameter 2: the same account). */
        private val MINE =
            """
            select w.id, w.kind, coalesce(w.name, p.display_name) as name, array[m.role] as roles, w.created_at, 0 as sort_order
              from workspace_member m
              join workspace w on w.id = m.workspace_id
              left join accountant_profile p on p.user_id = w.created_by
             where m.user_id = ?
            union all
            select f.id, 'firm', f.name, ms.roles, f.created_at, 1
              from membership ms
              join firm f on f.id = ms.firm_id
             where ms.user_id = ? and ms.status = 'active'
            """.trimIndent()

        /** The workspace of a new firm (parameters: firm id, creator, time). */
        const val FIRM_SQL =
            "insert into workspace (id, kind, firm_id, name, created_by, created_at) values (?, 'firm', ?, null, ?, ?)"

        /**
         * Gives an accountant-tier account its own workspace, with itself as the owner, unless it has one (parameter: the
         * account id). Does nothing for a personal account.
         */
        const val ENSURE_OWN_SQL =
            "with owner as (select u.id as user_id, gen_random_uuid() as workspace_id from app_user u " +
                "where u.id = ? and u.tier = 'accountant' and u.status <> 'deleted' " +
                "and not exists (select 1 from workspace_member m where m.user_id = u.id and m.role = 'owner')), " +
                "created as (insert into workspace (id, kind, firm_id, name, created_by, created_at) " +
                "select o.workspace_id, 'solo', null, null, o.user_id, now() from owner o returning id, created_by) " +
                "insert into workspace_member (workspace_id, user_id, role, added_at) " +
                "select c.id, c.created_by, 'owner', now() from created c"
    }
}

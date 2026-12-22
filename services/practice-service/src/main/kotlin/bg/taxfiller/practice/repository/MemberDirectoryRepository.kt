package bg.taxfiller.practice.repository

import org.springframework.jdbc.core.simple.JdbcClient
import java.util.UUID

/**
 * The firm roles of members (`member_role`), from identity's `identity.member.joined.v1` and from the members' own
 * tokens (a member who joined before this table existed, or whose roles changed since), and who of them is active.
 * Every call runs in a transaction bound to the firm.
 */
interface MemberDirectory {
    fun rolesChanged(
        firmId: UUID,
        memberSub: String,
        roles: List<String>,
    )

    /**
     * Members with any of [roles] who are not deactivated: `member_status` says inactive only after identity's
     * `identity.member.deactivated.v1`; a member it never announced but whose token named the roles counts as active.
     */
    fun activeWithRoles(
        firmId: UUID,
        roles: Set<String>,
    ): List<String>

    /**
     * Whether [memberSub] is a member seen active: announced active by identity's member events, or known from their own
     * token ([rolesChanged]) and not announced deactivated since.
     */
    fun isSeenActive(
        firmId: UUID,
        memberSub: String,
    ): Boolean

    /** Whether identity announced [memberSub] deactivated in the firm (and not joined again since). */
    fun isDeactivated(
        firmId: UUID,
        memberSub: String,
    ): Boolean
}

class JdbcMemberDirectory(
    private val jdbc: JdbcClient,
) : MemberDirectory {
    override fun rolesChanged(
        firmId: UUID,
        memberSub: String,
        roles: List<String>,
    ) {
        jdbc
            .sql(
                "insert into member_role (firm_id, member_sub, roles) values (?, ?, ?::text[]) " +
                    "on conflict (firm_id, member_sub) do update set roles = excluded.roles",
            ).params(firmId, memberSub, roles.distinct().sorted().toTypedArray())
            .update()
    }

    override fun activeWithRoles(
        firmId: UUID,
        roles: Set<String>,
    ): List<String> {
        if (roles.isEmpty()) return emptyList()
        return jdbc
            .sql(
                "select r.member_sub from member_role r left join member_status s on s.firm_id = r.firm_id " +
                    "and s.member_sub = r.member_sub where r.firm_id = ? and coalesce(s.active, true) and r.roles && ?::text[] " +
                    "order by r.member_sub",
            ).params(firmId, roles.sorted().toTypedArray())
            .query(String::class.java)
            .list()
    }

    override fun isDeactivated(
        firmId: UUID,
        memberSub: String,
    ): Boolean =
        jdbc
            .sql("select count(*) from member_status where firm_id = ? and member_sub = ? and not active")
            .params(firmId, memberSub)
            .query(Int::class.java)
            .single() > 0

    override fun isSeenActive(
        firmId: UUID,
        memberSub: String,
    ): Boolean =
        jdbc
            .sql(
                "select coalesce((select active from member_status where firm_id = ? and member_sub = ?), " +
                    "exists (select 1 from member_role where firm_id = ? and member_sub = ?))",
            ).params(firmId, memberSub, firmId, memberSub)
            .query(Boolean::class.java)
            .single()
}

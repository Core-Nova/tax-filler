package bg.taxfiller.accounting.repository

import org.springframework.jdbc.core.simple.JdbcClient
import java.util.UUID

/** The firm's active members, from the `member_status` projection of identity's events. */
fun interface MemberStore {
    fun active(firmId: UUID): List<String>
}

class JdbcMemberRepository(
    private val jdbc: JdbcClient,
) : MemberStore {
    override fun active(firmId: UUID): List<String> =
        jdbc
            .sql("select member_sub from member_status where firm_id = ? and active order by member_sub")
            .param(firmId)
            .query(String::class.java)
            .list()
}

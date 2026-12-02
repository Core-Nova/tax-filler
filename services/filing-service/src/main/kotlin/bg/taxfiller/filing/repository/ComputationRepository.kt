package bg.taxfiller.filing.repository

import bg.taxfiller.filing.model.StoredComputation
import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.stereotype.Repository
import java.sql.ResultSet
import java.util.UUID

/** Keeps the engine's result per case version. */
@Repository
class ComputationRepository(
    private val jdbc: JdbcClient,
    private val json: ObjectMapper,
) {
    /** The result computed for exactly this version, if there is one. A result of another version is never returned. */
    fun find(
        caseId: UUID,
        caseVersion: Int,
    ): StoredComputation? =
        jdbc
            .sql("$SELECT where case_id = ? and case_version = ?")
            .params(caseId, caseVersion)
            .query(::map)
            .optional()
            .orElse(null)

    /**
     * Stores the result with the pack version and, when the engine reported one, the pack checksum (PV17); when two
     * requests computed the same version at once the first stays and is returned.
     */
    fun save(
        caseId: UUID,
        caseVersion: Int,
        rulePackVersion: String,
        rulePackChecksum: String?,
        result: JsonNode,
    ): StoredComputation {
        jdbc
            .sql(
                """
                insert into computation (case_id, case_version, rule_pack_version, rule_pack_checksum, result)
                values (?, ?, ?, ?, ?::jsonb)
                on conflict (case_id, case_version) do nothing
                """.trimIndent(),
            ).params(caseId, caseVersion, rulePackVersion, rulePackChecksum, json.writeValueAsString(result))
            .update()
        return find(caseId, caseVersion)!!
    }

    /** The most recent stored result of the case, whatever version it was computed for (the export shows what was last calculated). */
    fun latest(caseId: UUID): StoredComputation? =
        jdbc
            .sql("$SELECT where case_id = ? order by case_version desc limit 1")
            .param(caseId)
            .query(::map)
            .optional()
            .orElse(null)

    private fun map(
        rs: ResultSet,
        @Suppress("UNUSED_PARAMETER") row: Int,
    ) = StoredComputation(
        caseId = rs.getObject("case_id", UUID::class.java),
        caseVersion = rs.getInt("case_version"),
        rulePackVersion = rs.getString("rule_pack_version"),
        rulePackChecksum = rs.getString("rule_pack_checksum"),
        computedAt = rs.getTimestamp("computed_at").toInstant(),
        result = json.readTree(rs.getString("result")),
    )

    private companion object {
        const val SELECT =
            "select case_id, case_version, rule_pack_version, rule_pack_checksum, result::text as result, computed_at from computation"
    }
}

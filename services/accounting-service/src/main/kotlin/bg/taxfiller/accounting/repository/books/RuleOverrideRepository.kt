package bg.taxfiller.accounting.repository.books

import bg.taxfiller.accounting.model.books.BookHome
import bg.taxfiller.accounting.model.books.RuleOverride
import bg.taxfiller.accounting.repository.instant
import bg.taxfiller.accounting.repository.sql
import com.fasterxml.jackson.core.type.TypeReference
import com.fasterxml.jackson.databind.ObjectMapper
import org.springframework.dao.DuplicateKeyException
import org.springframework.jdbc.core.simple.JdbcClient
import java.util.UUID

/** How companies want the posting rules: one row per company and rule. */
interface RuleOverrideStore {
    fun ofEntity(
        firmId: UUID,
        entityId: UUID,
    ): List<RuleOverride>

    /** Stores [override] as the version after the one that was read; false when somebody changed it meanwhile. */
    fun save(
        home: BookHome,
        override: RuleOverride,
    ): Boolean
}

class JdbcRuleOverrideRepository(
    private val jdbc: JdbcClient,
    private val json: ObjectMapper,
) : RuleOverrideStore {
    override fun ofEntity(
        firmId: UUID,
        entityId: UUID,
    ): List<RuleOverride> =
        jdbc
            .sql("select * from posting_rule_override where firm_id = ? and entity_id = ? order by rule")
            .params(firmId, entityId)
            .query { rs, _ ->
                RuleOverride(
                    rs.getString("rule"),
                    rs.getInt("version"),
                    rs.getBoolean("enabled"),
                    json.readValue(rs.getString("accounts"), ACCOUNTS),
                    rs.instant("updated_at"),
                    rs.getString("updated_by"),
                )
            }.list()

    override fun save(
        home: BookHome,
        override: RuleOverride,
    ): Boolean {
        val statement =
            if (override.version == 1) {
                "insert into posting_rule_override " +
                    "(firm_id, client_id, entity_id, rule, version, enabled, accounts, updated_at, updated_by) " +
                    "values (:firm, :client, :entity, :rule, :version, :enabled, cast(:accounts as jsonb), :at, :by)"
            } else {
                "update posting_rule_override set version = :version, enabled = :enabled, accounts = cast(:accounts as jsonb), " +
                    "updated_at = :at, updated_by = :by, client_id = :client " +
                    "where firm_id = :firm and entity_id = :entity and rule = :rule and version = :version - 1"
            }
        return try {
            jdbc
                .sql(statement)
                .param("firm", home.firmId)
                .param("client", home.clientId)
                .param("entity", home.entityId)
                .param("rule", override.rule)
                .param("version", override.version)
                .param("enabled", override.enabled)
                .param("accounts", json.writeValueAsString(override.accounts))
                .param("at", override.updatedAt.sql())
                .param("by", override.updatedBy)
                .update() == 1
        } catch (_: DuplicateKeyException) {
            false
        }
    }

    private companion object {
        val ACCOUNTS = object : TypeReference<Map<String, String>>() {}
    }
}

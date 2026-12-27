package bg.taxfiller.work.repository

import org.springframework.jdbc.core.simple.JdbcClient
import java.sql.Timestamp
import java.time.Instant
import java.util.UUID

/** A rule of the pack for one company or person. */
data class EntityRule(
    val entityId: UUID,
    val ruleKey: String,
)

/** The open deadlines a firm said do not apply (TX31), by year. Callers bind the firm first. */
interface DeadlineDecisionStore {
    fun notApplicable(
        firmId: UUID,
        year: Int,
    ): Set<EntityRule>

    /** Notes that [rule] does not apply in [year]; a decision already there keeps who made it and when. */
    fun save(
        firmId: UUID,
        year: Int,
        rule: EntityRule,
        by: String,
        at: Instant,
    )

    /** Takes the decision back; nothing happens when there is none. */
    fun remove(
        firmId: UUID,
        year: Int,
        rule: EntityRule,
    )
}

class JdbcDeadlineDecisionStore(
    private val jdbc: JdbcClient,
) : DeadlineDecisionStore {
    override fun notApplicable(
        firmId: UUID,
        year: Int,
    ): Set<EntityRule> =
        jdbc
            .sql("select entity_id, rule_key from deadline_not_applicable where firm_id = :firm and year = :year")
            .param("firm", firmId)
            .param("year", year)
            .query { rs, _ -> EntityRule(rs.getObject("entity_id", UUID::class.java), rs.getString("rule_key")) }
            .list()
            .toSet()

    override fun save(
        firmId: UUID,
        year: Int,
        rule: EntityRule,
        by: String,
        at: Instant,
    ) {
        jdbc
            .sql(
                "insert into deadline_not_applicable (firm_id, year, entity_id, rule_key, decided_by, decided_at) " +
                    "values (:firm, :year, :entity, :rule, :by, :at) on conflict do nothing",
            ).param("firm", firmId)
            .param("year", year)
            .param("entity", rule.entityId)
            .param("rule", rule.ruleKey)
            .param("by", by)
            .param("at", Timestamp.from(at))
            .update()
    }

    override fun remove(
        firmId: UUID,
        year: Int,
        rule: EntityRule,
    ) {
        jdbc
            .sql(
                "delete from deadline_not_applicable where firm_id = :firm and year = :year and entity_id = :entity and rule_key = :rule",
            ).param("firm", firmId)
            .param("year", year)
            .param("entity", rule.entityId)
            .param("rule", rule.ruleKey)
            .update()
    }
}

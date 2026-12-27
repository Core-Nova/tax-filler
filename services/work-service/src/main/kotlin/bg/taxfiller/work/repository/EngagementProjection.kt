package bg.taxfiller.work.repository

import bg.taxfiller.work.model.EngagementSubject
import bg.taxfiller.work.model.KnownEngagement
import org.springframework.jdbc.core.simple.JdbcClient
import java.sql.ResultSet
import java.time.LocalDate
import java.util.UUID

/** The firm's engagements as practice-service's events told them (TX04, `client_engagement`). Callers bind the firm first. */
interface EngagementProjection {
    /** Keeps [engagement]; what is held already stays but for a start it lacked (the end may arrive before the start). */
    fun started(
        firmId: UUID,
        serviceKey: String,
        engagement: KnownEngagement,
    )

    /** Marks it ended on [KnownEngagement.endsOn], keeping one that was never announced as started too. */
    fun ended(
        firmId: UUID,
        serviceKey: String,
        engagement: KnownEngagement,
    )

    /** The engagements of [serviceKey], ended ones too, in a stable order. */
    fun of(
        firmId: UUID,
        serviceKey: String,
    ): List<KnownEngagement>
}

class JdbcEngagementProjection(
    private val jdbc: JdbcClient,
) : EngagementProjection {
    override fun started(
        firmId: UUID,
        serviceKey: String,
        engagement: KnownEngagement,
    ) = save(firmId, serviceKey, engagement, "starts_on = excluded.starts_on, only_period = excluded.only_period")

    override fun ended(
        firmId: UUID,
        serviceKey: String,
        engagement: KnownEngagement,
    ) = save(firmId, serviceKey, engagement, "ends_on = excluded.ends_on")

    private fun save(
        firmId: UUID,
        serviceKey: String,
        engagement: KnownEngagement,
        onConflict: String,
    ) {
        val subject = engagement.subject
        jdbc
            .sql(
                "insert into client_engagement " +
                    "(firm_id, engagement_id, client_id, entity_id, service_key, starts_on, ends_on, only_period) " +
                    "values (?, ?, ?, ?, ?, ?, ?, ?) on conflict (firm_id, engagement_id) do update set $onConflict",
            ).param(firmId)
            .param(subject.engagementId)
            .param(subject.clientId)
            .param(subject.entityId)
            .param(serviceKey)
            .param(engagement.startsOn)
            .param(engagement.endsOn)
            .param(engagement.onlyPeriod)
            .update()
    }

    override fun of(
        firmId: UUID,
        serviceKey: String,
    ): List<KnownEngagement> =
        jdbc
            .sql("select * from client_engagement where firm_id = ? and service_key = ? order by engagement_id")
            .params(firmId, serviceKey)
            .query { rs, _ -> read(rs) }
            .list()

    private fun read(rs: ResultSet): KnownEngagement {
        val client = rs.getObject("client_id", UUID::class.java)
        val entity = rs.getObject("entity_id", UUID::class.java)
        return KnownEngagement(
            EngagementSubject(client, entity, rs.getObject("engagement_id", UUID::class.java)),
            rs.getObject("starts_on", LocalDate::class.java),
            rs.getObject("ends_on", LocalDate::class.java),
            rs.getString("only_period"),
        )
    }
}

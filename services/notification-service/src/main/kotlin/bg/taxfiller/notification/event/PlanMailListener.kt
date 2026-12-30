package bg.taxfiller.notification.event

import bg.taxfiller.messaging.ConsumerRunner
import bg.taxfiller.messaging.Event
import bg.taxfiller.notification.model.EarlyStartRecord
import bg.taxfiller.notification.model.PlanMailEvent
import bg.taxfiller.notification.model.PlanMailKind
import bg.taxfiller.notification.model.PlanPurchasedEvent
import bg.taxfiller.notification.model.PlanWithdrawnEvent
import bg.taxfiller.notification.model.StatementContent
import bg.taxfiller.notification.service.PlanMailService
import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import org.slf4j.LoggerFactory
import org.springframework.context.SmartLifecycle
import java.time.Instant
import java.time.OffsetDateTime
import java.util.UUID

/**
 * Reads `billing.plan.purchased.v1` and `billing.plan.withdrawn.v1` of billing-service (tolerant: unknown fields and a
 * newer `schemaVersion` are ignored) and hands them to [PlanMailService]. A malformed event is dropped (acknowledged);
 * a failure to ask identity-service or to send throws, so the queue redelivers.
 */
class PlanMailListener(
    private val json: ObjectMapper,
    private val service: PlanMailService,
) {
    private val log = LoggerFactory.getLogger(PlanMailListener::class.java)

    fun onEvent(
        kind: PlanMailKind,
        event: Event,
    ) {
        val mail = runCatching { parse(json.readTree(event.data), kind) }.getOrNull()
        if (mail == null) {
            log.warn("dropped a malformed plan event kind={} deliveries={}", kind.template, event.deliveries)
            return
        }
        service.handle(mail)
    }

    private fun parse(
        node: JsonNode,
        kind: PlanMailKind,
    ): PlanMailEvent =
        when (kind) {
            PlanMailKind.PURCHASED -> purchased(node)
            PlanMailKind.WITHDRAWN -> withdrawn(node)
        }

    private fun purchased(node: JsonNode): PlanPurchasedEvent =
        PlanPurchasedEvent(
            accountId = uuid(node, "accountId"),
            purchaseId = uuid(node, "purchaseId"),
            concludedAt = time(node, "concludedAt"),
            withdrawalEndsAt = time(node, "withdrawalEndsAt"),
            serviceStartsAt = time(node, "serviceStartsAt"),
            earlyStart =
                if (node.required("earlyStart").asBoolean()) {
                    EarlyStartRecord(
                        requestVersion = text(node, "earlyStartRequestVersion"),
                        requestedAt = time(node, "earlyStartRequestedAt"),
                        acknowledgementVersion = text(node, "acknowledgementVersion"),
                        acknowledgedAt = time(node, "acknowledgedAt"),
                    )
                } else {
                    null
                },
        )

    private fun withdrawn(node: JsonNode): PlanWithdrawnEvent =
        PlanWithdrawnEvent(
            accountId = uuid(node, "accountId"),
            purchaseId = uuid(node, "purchaseId"),
            statementVersion = text(node, "statementVersion"),
            receivedAt = time(node, "receivedAt"),
            refundDue = node.required("refundDue").asBoolean(),
            statement = statement(node),
        )

    /** The statement's content, null on an event without the name: the receipt then goes without repeating it. */
    private fun statement(node: JsonNode): StatementContent? {
        if (!node.hasNonNull("consumerName") || !node.hasNonNull("concludedAt")) return null
        return StatementContent(text(node, "consumerName"), text(node, "planKey"), time(node, "concludedAt"))
    }

    private fun uuid(
        node: JsonNode,
        field: String,
    ): UUID = UUID.fromString(text(node, field))

    private fun time(
        node: JsonNode,
        field: String,
    ): Instant = OffsetDateTime.parse(text(node, field)).toInstant()

    private fun text(
        node: JsonNode,
        field: String,
    ): String = node.required(field).asText().also { require(it.isNotBlank()) }
}

/** The durable consumers of the plan events on the BILLING stream while the application is up. */
class PlanMailConsumers(
    private val runners: List<ConsumerRunner>,
) : SmartLifecycle {
    override fun start() {
        runners.forEach { it.start() }
    }

    override fun stop() = runners.forEach { it.close() }

    override fun isRunning(): Boolean = runners.any { it.running }
}

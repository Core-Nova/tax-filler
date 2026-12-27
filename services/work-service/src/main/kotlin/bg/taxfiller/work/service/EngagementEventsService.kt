package bg.taxfiller.work.service

import bg.taxfiller.messaging.EngagementChanged
import bg.taxfiller.work.model.EngagementSubject
import bg.taxfiller.work.model.KnownEngagement
import bg.taxfiller.work.repository.EngagementProjection
import java.time.LocalDate
import java.time.ZoneOffset
import java.util.UUID

/**
 * Keeps this service's copy of the firm's engagements from practice-service's events (TX04), whatever the flags say, so the
 * schedule knows them on the day it is switched on. A redelivery writes the same row. An event from before the client
 * group was part of it is left out: such an engagement is known by its first job, as before.
 */
class EngagementEventsService(
    private val projection: EngagementProjection,
    private val transactions: FirmTransactions,
) {
    fun started(event: EngagementChanged) {
        val clientId = event.clientId ?: return
        val period = if (event.singlePeriod) event.period else null
        transactions.inFirm(event.firmId) {
            projection.started(event.firmId, event.serviceKey, engagement(event, clientId, event.startsOn, null, period))
        }
    }

    fun ended(event: EngagementChanged) {
        val clientId = event.clientId ?: return
        val day = event.endsOn ?: LocalDate.ofInstant(event.occurredAt, ZoneOffset.UTC)
        transactions.inFirm(event.firmId) {
            projection.ended(event.firmId, event.serviceKey, engagement(event, clientId, event.startsOn, day, null))
        }
    }

    private fun engagement(
        event: EngagementChanged,
        clientId: UUID,
        startsOn: LocalDate?,
        endsOn: LocalDate?,
        onlyPeriod: String?,
    ) = KnownEngagement(EngagementSubject(clientId, event.entityId, event.engagementId), startsOn, endsOn, onlyPeriod)
}

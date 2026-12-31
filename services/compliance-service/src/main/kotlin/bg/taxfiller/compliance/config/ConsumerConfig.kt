package bg.taxfiller.compliance.config

import bg.taxfiller.compliance.event.ComplianceEventConsumers
import bg.taxfiller.compliance.event.DocumentEventsListener
import bg.taxfiller.compliance.event.MemberEventsListener
import bg.taxfiller.compliance.event.PracticeEventsListener
import bg.taxfiller.compliance.service.AccessEventsService
import bg.taxfiller.compliance.service.EvidenceChecks
import bg.taxfiller.compliance.service.EvidenceReleases
import bg.taxfiller.compliance.service.FirmTransactions
import bg.taxfiller.compliance.service.MemberStatusService
import bg.taxfiller.compliance.service.RetentionService
import bg.taxfiller.messaging.ConsumerRunner
import bg.taxfiller.messaging.ConsumerSettings
import bg.taxfiller.messaging.DocumentEvents
import bg.taxfiller.messaging.Event
import bg.taxfiller.messaging.FirmEvents
import bg.taxfiller.messaging.PracticeEvents
import bg.taxfiller.messaging.StreamSpec
import bg.taxfiller.records.AccessProjection
import com.fasterxml.jackson.databind.ObjectMapper
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration

/** The listeners of identity's and practice's events (they always exist; tests call them). */
@Configuration
class EventListenersConfig {
    @Bean
    fun memberEventsListener(
        projection: AccessProjection,
        transactions: FirmTransactions,
        json: ObjectMapper,
    ): MemberEventsListener = MemberEventsListener(MemberStatusService(projection, transactions), json)

    @Bean
    fun practiceEventsListener(
        projection: AccessProjection,
        transactions: FirmTransactions,
        retention: RetentionService,
        json: ObjectMapper,
    ): PracticeEventsListener = PracticeEventsListener(AccessEventsService(projection, transactions), retention, json)

    @Bean
    fun documentEventsListener(
        evidence: EvidenceReleases,
        transactions: FirmTransactions,
        json: ObjectMapper,
    ): DocumentEventsListener = DocumentEventsListener(EvidenceChecks(evidence.references, evidence.events, transactions), json)
}

/**
 * The durable consumers (asyncapi: `compliance-identity-member-joined`, `compliance-practice-client-access-changed`,
 * `compliance-practice-client-status-changed`, ...).
 */
@Configuration
@ConditionalOnProperty(prefix = "taxfiller.compliance", name = ["consumers-enabled"], havingValue = "true", matchIfMissing = true)
class EventConsumerConfig {
    @Bean
    fun complianceEventConsumers(
        props: ComplianceProperties,
        members: MemberEventsListener,
        practice: PracticeEventsListener,
        documents: DocumentEventsListener,
    ): ComplianceEventConsumers {
        val identity = FirmEvents.streamSpec
        val practiceStream = PracticeEvents.streamSpec
        return ComplianceEventConsumers(
            listOf(
                runner(props, identity, "compliance-identity-member-joined", FirmEvents.MEMBER_JOINED, members::onJoined),
                runner(props, identity, "compliance-identity-member-deactivated", FirmEvents.MEMBER_DEACTIVATED, members::onDeactivated),
                runner(
                    props,
                    practiceStream,
                    "compliance-practice-client-access-changed",
                    PracticeEvents.CLIENT_ACCESS_CHANGED,
                    practice::onClientAccessChanged,
                ),
                runner(
                    props,
                    practiceStream,
                    "compliance-practice-client-status-changed",
                    PracticeEvents.CLIENT_STATUS_CHANGED,
                    practice::onClientStatusChanged,
                ),
                runner(
                    props,
                    practiceStream,
                    "compliance-practice-portal-access-changed",
                    PracticeEvents.PORTAL_ACCESS_CHANGED,
                    practice::onPortalAccessChanged,
                ),
                runner(
                    props,
                    DocumentEvents.streamSpec,
                    "compliance-document-evidence-unconfirmed",
                    DocumentEvents.EVIDENCE_UNCONFIRMED,
                    documents::onEvidenceUnconfirmed,
                ),
            ),
        )
    }

    private fun runner(
        props: ComplianceProperties,
        stream: StreamSpec,
        durable: String,
        subject: String,
        handler: (Event) -> Unit,
    ): ConsumerRunner =
        ConsumerRunner(props.natsUrl, "compliance-service-$durable", stream, ConsumerSettings(stream.name, durable, subject), handler)
}

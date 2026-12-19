package bg.taxfiller.conversation.config

import bg.taxfiller.conversation.crypto.HmacInboundSignature
import bg.taxfiller.conversation.event.ConversationEventRecorder
import bg.taxfiller.conversation.mapper.DeliveryEventParser
import bg.taxfiller.conversation.model.DeliveryReportReader
import bg.taxfiller.conversation.model.FeatureFlags
import bg.taxfiller.conversation.repository.DeliveryEvents
import bg.taxfiller.conversation.repository.JdbcDeliveryStore
import bg.taxfiller.conversation.repository.OutboundMessages
import bg.taxfiller.conversation.service.BounceAttention
import bg.taxfiller.conversation.service.DeliveryPorts
import bg.taxfiller.conversation.service.DeliveryStatusService
import bg.taxfiller.conversation.service.FirmTransactions
import bg.taxfiller.conversation.service.InboundReplies
import bg.taxfiller.conversation.service.MailDeliveryMoves
import bg.taxfiller.conversation.service.MailReplies
import bg.taxfiller.conversation.service.OutboundMailLog
import bg.taxfiller.conversation.service.RecordStore
import bg.taxfiller.conversation.service.RecordTransitionService
import bg.taxfiller.conversation.service.SentMailLog
import bg.taxfiller.conversation.service.WebhookSignatureCheck
import com.fasterxml.jackson.databind.ObjectMapper
import jakarta.validation.Validator
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.jdbc.core.simple.JdbcClient
import java.time.Clock
import java.time.Duration

/**
 * AX08: provider delivery events and inbound replies drive the firm's sent mail. The provider ids of sent mail and the
 * events applied (`JdbcDeliveryStore`), our provider-neutral payload ([DeliveryEventParser]; a vendor's format is
 * another [DeliveryReportReader]), the webhook signed like the inbound one under its own secret
 * (`taxfiller.conversation.delivery.signing-secret`, never logged), the moves and the hard-bounce triage item.
 */
@Configuration
class DeliveryConfig {
    @Bean
    fun deliveryStore(jdbc: JdbcClient): JdbcDeliveryStore = JdbcDeliveryStore(jdbc)

    @Bean
    fun sentMailLog(
        outbound: OutboundMessages,
        clock: Clock,
    ): SentMailLog = OutboundMailLog(outbound, clock)

    @Bean
    fun deliveryReportReader(
        json: ObjectMapper,
        validator: Validator,
    ): DeliveryReportReader = DeliveryEventParser(json, validator)

    @Bean
    fun bounceAttention(
        store: RecordStore,
        events: ConversationEventRecorder,
        json: ObjectMapper,
        clock: Clock,
    ): BounceAttention = BounceAttention(store, events, json, clock)

    @Bean
    fun mailDeliveryMoves(
        store: RecordStore,
        transitions: RecordTransitionService,
        attention: BounceAttention,
        flags: FeatureFlags,
    ): MailDeliveryMoves = MailDeliveryMoves(store, transitions, attention, flags)

    @Bean
    fun inboundReplies(
        outbound: OutboundMessages,
        moves: MailDeliveryMoves,
        clock: Clock,
    ): InboundReplies = MailReplies(outbound, moves, clock)

    @Bean
    fun deliveryPorts(
        props: ConversationProperties,
        reader: DeliveryReportReader,
        events: DeliveryEvents,
        clock: Clock,
    ): DeliveryPorts =
        DeliveryPorts(
            WebhookSignatureCheck(
                HmacInboundSignature(props.delivery.signingSecret),
                props.delivery.maxBytes,
                Duration.ofSeconds(props.inbound.maxSkewSeconds),
                clock,
            ),
            reader,
            events,
        )

    @Bean
    fun deliveryStatusService(
        transactions: FirmTransactions,
        ports: DeliveryPorts,
        moves: MailDeliveryMoves,
        props: ConversationProperties,
        clock: Clock,
    ): DeliveryStatusService = DeliveryStatusService(transactions, ports, moves, props.delivery.acceptOpened, clock)
}

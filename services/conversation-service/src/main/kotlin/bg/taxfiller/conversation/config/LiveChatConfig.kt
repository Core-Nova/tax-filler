package bg.taxfiller.conversation.config

import bg.taxfiller.conversation.event.ConversationEventRecorder
import bg.taxfiller.conversation.event.LiveChatEvents
import bg.taxfiller.conversation.event.OutboxLiveChatEvents
import bg.taxfiller.conversation.model.FeatureFlags
import bg.taxfiller.conversation.repository.AbsenceCoverStore
import bg.taxfiller.conversation.repository.ChatReadStore
import bg.taxfiller.conversation.repository.JdbcChatReads
import bg.taxfiller.conversation.service.ClientLeads
import bg.taxfiller.conversation.service.FirmTransactions
import bg.taxfiller.conversation.service.LiveChatPorts
import bg.taxfiller.conversation.service.LiveChatService
import bg.taxfiller.conversation.service.ThreadAccess
import bg.taxfiller.messaging.OutboxStore
import com.fasterxml.jackson.databind.ObjectMapper
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.jdbc.core.simple.JdbcClient
import java.time.Clock

/** Live chat (AF15, flag `firm.live_chat`): both sides' read markers, the chat events and the lead's notice. */
@Configuration
class LiveChatConfig {
    @Bean
    fun chatReads(jdbc: JdbcClient): ChatReadStore = JdbcChatReads(jdbc)

    @Bean
    fun liveChatEvents(
        outbox: OutboxStore,
        json: ObjectMapper,
        clock: Clock,
    ): LiveChatEvents = OutboxLiveChatEvents(outbox, json, clock)

    @Bean
    fun clientLeads(store: AbsenceCoverStore): ClientLeads = ClientLeads(store::leadOf)

    @Bean
    fun liveChatPorts(
        flags: FeatureFlags,
        reads: ChatReadStore,
        events: LiveChatEvents,
        notices: ConversationEventRecorder,
        leads: ClientLeads,
    ): LiveChatPorts = LiveChatPorts(flags, reads, events, notices, leads)

    @Bean
    fun liveChatService(
        transactions: FirmTransactions,
        access: ThreadAccess,
        ports: LiveChatPorts,
        clock: Clock,
    ): LiveChatService = LiveChatService(transactions, access, ports, clock)
}

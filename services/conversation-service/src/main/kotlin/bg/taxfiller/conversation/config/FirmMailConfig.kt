package bg.taxfiller.conversation.config

import bg.taxfiller.contracts.practice.PracticeRestClient
import bg.taxfiller.conversation.client.HttpAttachmentFiler
import bg.taxfiller.conversation.client.HttpContactDirectory
import bg.taxfiller.conversation.client.JndiDnsLookup
import bg.taxfiller.conversation.client.MailpitInboundSource
import bg.taxfiller.conversation.crypto.HmacInboundSignature
import bg.taxfiller.conversation.event.InboundMailPollScheduler
import bg.taxfiller.conversation.mapper.MimeMailParser
import bg.taxfiller.conversation.model.AttachmentFiler
import bg.taxfiller.conversation.model.BodyCipher
import bg.taxfiller.conversation.model.ContactDirectory
import bg.taxfiller.conversation.model.DnsLookup
import bg.taxfiller.conversation.model.FeatureFlags
import bg.taxfiller.conversation.model.MimeLimits
import bg.taxfiller.conversation.model.RawMailParser
import bg.taxfiller.conversation.repository.FirmMailStore
import bg.taxfiller.conversation.repository.InboundMessages
import bg.taxfiller.conversation.repository.JdbcFirmMailStore
import bg.taxfiller.conversation.service.FirmMailAddresses
import bg.taxfiller.conversation.service.FirmMailEnvelope
import bg.taxfiller.conversation.service.FirmMailSettingsParts
import bg.taxfiller.conversation.service.FirmMailSettingsService
import bg.taxfiller.conversation.service.FirmTransactions
import bg.taxfiller.conversation.service.InboundMailPoller
import bg.taxfiller.conversation.service.InboundMailService
import bg.taxfiller.conversation.service.MailDomains
import bg.taxfiller.conversation.service.OutboundEnvelope
import bg.taxfiller.conversation.service.RawMailIngestion
import bg.taxfiller.conversation.service.RawMailMatching
import bg.taxfiller.conversation.service.RawMailParts
import bg.taxfiller.conversation.service.RawMailStorage
import bg.taxfiller.conversation.service.RawMailWebhook
import bg.taxfiller.conversation.service.RecordStore
import bg.taxfiller.conversation.service.WebhookSignatureCheck
import bg.taxfiller.security.Scopes
import bg.taxfiller.security.service.ClientCredentialsTokens
import bg.taxfiller.security.service.HttpTokenEndpoint
import bg.taxfiller.security.service.ServiceClientCredentials
import com.fasterxml.jackson.databind.ObjectMapper
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.scheduling.annotation.EnableScheduling
import org.springframework.web.client.RestClient
import java.time.Clock
import java.time.Duration

/**
 * AF14 (flag `firm.mail`): the firm's mail settings and DNS check, the outbound envelope, raw inbound mail (parser,
 * routing, the relay webhook) and its two service calls (practice-service's contact match, document-service's firm
 * files), each with this service's machine token. Without a token endpoint and secret the calls are not made: no
 * sender is matched and attachments are kept as type and size only.
 */
@Configuration
class FirmMailConfig {
    @Bean
    fun firmMailStore(
        jdbc: JdbcClient,
        json: ObjectMapper,
    ): FirmMailStore = JdbcFirmMailStore(jdbc, json)

    @Bean
    fun mailDomains(props: ConversationProperties): MailDomains =
        props.firmMail.let { MailDomains(it.domain, it.spfInclude, it.dkimTarget, it.dmarcReports) }

    @Bean
    fun dnsLookup(): DnsLookup = JndiDnsLookup()

    @Bean
    fun firmMailSettingsParts(
        flags: FeatureFlags,
        store: FirmMailStore,
        records: RecordStore,
        dns: DnsLookup,
        domains: MailDomains,
    ): FirmMailSettingsParts = FirmMailSettingsParts(flags, store, records, dns, domains)

    @Bean
    fun firmMailSettingsService(
        transactions: FirmTransactions,
        parts: FirmMailSettingsParts,
        clock: Clock,
    ): FirmMailSettingsService = FirmMailSettingsService(transactions, parts, clock)

    @Bean
    fun firmMailAddresses(
        cipher: BodyCipher,
        store: FirmMailStore,
        domains: MailDomains,
    ): FirmMailAddresses = FirmMailAddresses(cipher, store, domains.domain)

    @Bean
    fun outboundEnvelope(
        flags: FeatureFlags,
        store: FirmMailStore,
        addresses: FirmMailAddresses,
        domains: MailDomains,
        clock: Clock,
    ): OutboundEnvelope = FirmMailEnvelope(flags, store, addresses, domains.domain, clock)

    @Bean
    fun rawMailParser(props: ConversationProperties): RawMailParser =
        props.firmMail.let {
            MimeMailParser(
                MimeLimits(
                    it.maxBytes,
                    it.maxParts,
                    it.maxDepth,
                    it.maxAttachments,
                    it.maxAttachmentBytes,
                    it.maxTextChars,
                    it.maxHeaderChars,
                ),
            )
        }

    @Bean
    fun contactDirectory(
        props: ConversationProperties,
        clock: Clock,
    ): ContactDirectory {
        val mail = props.firmMail
        val tokens = tokens(mail, Scopes.CONTACTS_MATCH, clock)
        if (mail.contactsUrl.isBlank() || tokens == null) return ContactDirectory { _, _ -> null }
        return HttpContactDirectory(PracticeRestClient(RestClient.builder().baseUrl(mail.contactsUrl.trimEnd('/')).build()), tokens)
    }

    /**
     * document-service's firm files (AF14a, scope `files:ingest`): attachments are filed without a client when the sender
     * is unknown, and follow the thread when it is filed to one. Without the URL or a machine token nothing is filed and
     * attachments are kept as type and size only (`not_filed`); tests give a fake.
     */
    @Bean
    fun attachmentFiler(
        props: ConversationProperties,
        clock: Clock,
    ): AttachmentFiler {
        val mail = props.firmMail
        val tokens = tokens(mail, Scopes.FILES_INGEST, clock)
        if (mail.documentsUrl.isBlank() || tokens == null) return AttachmentFiler { _, _ -> null }
        return HttpAttachmentFiler(mail.documentsUrl, tokens)
    }

    @Bean
    fun rawMailStorage(
        store: FirmMailStore,
        messages: InboundMessages,
        records: RecordStore,
        inbound: InboundMailService,
        json: ObjectMapper,
    ): RawMailStorage = RawMailStorage(store, messages, records, inbound, json)

    @Bean
    fun rawMailMatching(
        addresses: FirmMailAddresses,
        directory: ContactDirectory,
        filer: AttachmentFiler,
    ): RawMailMatching = RawMailMatching(addresses, directory, filer)

    @Bean
    fun rawMailParts(
        parser: RawMailParser,
        storage: RawMailStorage,
        matching: RawMailMatching,
        flags: FeatureFlags,
    ): RawMailParts = RawMailParts(parser, storage, matching, flags)

    @Bean
    fun rawMailIngestion(
        transactions: FirmTransactions,
        parts: RawMailParts,
        clock: Clock,
    ): RawMailIngestion = RawMailIngestion(transactions, parts, clock)

    @Bean
    fun rawMailWebhook(
        props: ConversationProperties,
        ingestion: RawMailIngestion,
        clock: Clock,
    ): RawMailWebhook =
        RawMailWebhook(
            WebhookSignatureCheck(
                HmacInboundSignature(props.inbound.signingSecret),
                props.firmMail.maxBytes,
                Duration.ofSeconds(props.inbound.maxSkewSeconds),
                clock,
            ),
            ingestion,
        )

    @Bean
    fun inboundMailPoller(
        props: ConversationProperties,
        ingestion: RawMailIngestion,
    ): InboundMailPoller = InboundMailPoller(MailpitInboundSource(props.firmMail.mailpitUrl, props.firmMail.domain), ingestion)

    private fun tokens(
        mail: ConversationProperties.FirmMail,
        scope: String,
        clock: Clock,
    ): ClientCredentialsTokens? {
        if (mail.tokenUri.isBlank() || mail.clientSecret.isBlank()) return null
        return ClientCredentialsTokens(
            HttpTokenEndpoint(mail.tokenUri),
            ServiceClientCredentials(mail.clientId, mail.clientSecret),
            scope,
            clock,
        )
    }
}

/** Development: polls Mailpit for mail to firm addresses (`taxfiller.conversation.firm-mail.mailpit-poll-enabled`, off by default). */
@Configuration
@EnableScheduling
@ConditionalOnProperty(prefix = "taxfiller.conversation.firm-mail", name = ["mailpit-poll-enabled"], havingValue = "true")
class MailpitPollConfig {
    @Bean
    fun inboundMailPollScheduler(
        poller: InboundMailPoller,
        props: ConversationProperties,
    ): InboundMailPollScheduler = InboundMailPollScheduler(poller, props.firmMail.pollBatch)
}

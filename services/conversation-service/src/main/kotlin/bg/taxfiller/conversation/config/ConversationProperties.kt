package bg.taxfiller.conversation.config

import org.springframework.boot.context.properties.ConfigurationProperties

private const val DEFAULT_MAX_BYTES = 1_048_576
private const val DEFAULT_SKEW_SECONDS = 300L
private const val DEFAULT_RESEAL_INTERVAL_MS = 300_000L
private const val DEFAULT_RESEAL_BATCH = 200
private const val DEFAULT_RAW_MAX_BYTES = 26_214_400
private const val DEFAULT_ATTACHMENT_BYTES = 10_485_760
private const val DEFAULT_DELIVERY_MAX_BYTES = 65_536

/**
 * `taxfiller.conversation`: NATS, the consumers, the outbox relay, the flags this environment turns on, the inbound
 * webhook (signing secret, size limit, inbound domain), the body keys, the snooze sweep, the owners of commented records
 * and the firm's e-mail (schedule sweep, `Message-ID` domain, where template names come from), and the delivery-event
 * webhook (AX08).
 */
@ConfigurationProperties("taxfiller.conversation")
data class ConversationProperties(
    val natsUrl: String = "nats://localhost:4222",
    /** The durable consumers (identity members, practice access); tests switch them off and call the listeners. */
    val consumersEnabled: Boolean = true,
    val outbox: Outbox = Outbox(),
    val flags: Flags = Flags(),
    val inbound: Inbound = Inbound(),
    val crypto: Crypto = Crypto(),
    val snooze: Snooze = Snooze(),
    val comments: Comments = Comments(),
    val mail: Mail = Mail(),
    val firmMail: FirmMail = FirmMail(),
    val delivery: Delivery = Delivery(),
) {
    /** AX08: the provider's delivery-event webhook (`/v1/inbound/delivery-events`), signed like the inbound one under its own secret. */
    data class Delivery(
        /** HMAC-SHA256 key shared with the mail provider for delivery events, not the inbound one. Empty refuses every call. Never logged. */
        val signingSecret: String = "",
        /** The largest body taken (413 above it). */
        val maxBytes: Int = DEFAULT_DELIVERY_MAX_BYTES,
        /** Whether provider-reported opens move mail to `opened`; off, `opened` events are taken and ignored. No tracking is added here. */
        val acceptOpened: Boolean = false,
    )

    /** AF14 (flag `firm.mail`): firm addresses, raw inbound mail, its limits and sources, contact matching and attachment filing. */
    data class FirmMail(
        /** The domain firm addresses live on (`<slug>@domain`, `<slug>+r-<token>@domain`). */
        val domain: String = "mail.taxfiller.localhost",
        /** What a custom domain's SPF record includes (the mail provider's). */
        val spfInclude: String = "spf.mail.taxfiller.localhost",
        /** The host the custom domains' DKIM CNAMEs point at (`<slug>-<selector>._domainkey.<host>`); the provider keeps the keys. */
        val dkimTarget: String = "dkim.mail.taxfiller.localhost",
        /** Where DMARC aggregate reports go. */
        val dmarcReports: String = "dmarc@mail.taxfiller.localhost",
        val maxBytes: Int = DEFAULT_RAW_MAX_BYTES,
        val maxParts: Int = 100,
        val maxDepth: Int = 10,
        val maxAttachments: Int = 20,
        val maxAttachmentBytes: Int = DEFAULT_ATTACHMENT_BYTES,
        val maxTextChars: Int = 20000,
        val maxHeaderChars: Int = 8000,
        /** Development: poll Mailpit's HTTP API for mail to firm addresses (production pushes to the signed webhook). */
        val mailpitPollEnabled: Boolean = false,
        val mailpitUrl: String = "http://localhost:8025",
        val pollIntervalMs: Long = 15000,
        val pollBatch: Int = 25,
        /** practice-service, asked which client a sender's address belongs to (service token, scope `contacts:match`). */
        val contactsUrl: String = "",
        /** document-service, where attachments are filed (service token, scope `files:ingest`, AF14a); empty: attachments are not filed. */
        val documentsUrl: String = "",
        /** identity-service's token endpoint and this service's machine client, for the call above; empty: no calls. */
        val tokenUri: String = "",
        val clientId: String = "taxfiller-conversation-service",
        val clientSecret: String = "",
    )

    data class Mail(
        /** The schedule sweep that sends due scheduled mail; tests switch it off and call it. */
        val scheduleEnabled: Boolean = true,
        val intervalMs: Long = 60000,
        val batchSize: Int = 50,
        /** The domain of the `Message-ID` of the firm's e-mail (`<mail id@domain>`). */
        val messageIdDomain: String = "mail.taxfiller.localhost",
        /** practice-service, asked for the client and entity names a template's placeholders take (the caller's token forwarded). */
        val practiceUrl: String = "http://localhost:8091",
        /**
         * How long a mail claimed for sending (`send_check`) may be handed over before a member can mark it not sent
         * (`confirm_not_sent`); before that the hand-over may still be running (409 `send_in_progress`).
         */
        val sendGraceSeconds: Long = 600,
    )

    data class Comments(
        /**
         * The services asked whether a caller may read a commented record: `service:type=<URL of its records>` (for
         * example `work:job=http://localhost:8092/v1/jobs`). A kind not listed cannot be commented on (404).
         */
        val records: List<String> = emptyList(),
    )

    data class Inbound(
        /** HMAC-SHA256 key shared with the mail provider (`X-Signature`). Empty refuses every inbound call. Never logged. */
        val signingSecret: String = "",
        /** The largest webhook body taken (413 above it). */
        val maxBytes: Int = DEFAULT_MAX_BYTES,
        /** How far the provider's `X-Timestamp` may be from this service's clock. */
        val maxSkewSeconds: Long = DEFAULT_SKEW_SECONDS,
        /** The domain of the per-mailbox inbound addresses (`in+<token>@<domain>`). */
        val domain: String = "inbound.taxfiller.localhost",
    )

    data class Crypto(
        /** `kid1:base64key,kid2:base64key` (32 bytes each, AES-256); empty = development key, refused behind https. */
        val bodyKeys: String = "",
        /** The key id new values are sealed with; empty = the first of [bodyKeys]. */
        val activeKey: String = "",
        /** The re-seal job (P07): moves sealed values and their keyed indexes to the active key; tests switch it off and call it. */
        val resealEnabled: Boolean = true,
        val resealIntervalMs: Long = DEFAULT_RESEAL_INTERVAL_MS,
        val resealBatch: Int = DEFAULT_RESEAL_BATCH,
    )

    data class Snooze(
        /** The sweep that wakes snoozed triage items; tests switch it off and call it. */
        val sweepEnabled: Boolean = true,
        val intervalMs: Long = 60000,
        val batchSize: Int = 100,
    )

    data class Outbox(
        /** On by default; tests switch it off and run the relay themselves. */
        val relayEnabled: Boolean = true,
        val intervalMs: Long = 2000,
        val batchSize: Int = 50,
        val baseBackoffSeconds: Long = 5,
        val maxBackoffSeconds: Long = 900,
        val retentionDays: Long = 7,
    )

    data class Flags(
        /** Flag keys switched on for everyone in this environment; every other flag keeps its registry default. */
        val enabled: List<String> = emptyList(),
        val environment: String = "local",
    )
}

package bg.taxfiller.notification.model

import java.math.BigDecimal
import java.time.Instant
import java.util.UUID

/** Where a text template may be used: every catalogue notice, or the `notify.sms.requested` command (AF21). */
enum class TextUse(
    val code: String,
) {
    NOTICE("notice"),
    COMMAND("command"),
    ;

    companion object {
        fun fromCode(code: String): TextUse? = entries.firstOrNull { it.code == code }
    }
}

/** One fixed text of `catalogue/texts.yaml`: its wording per language and the placeholders it uses. */
data class TextTemplate(
    val name: String,
    val use: TextUse,
    val params: Set<String>,
    val bodies: Map<TemplateLocale, String>,
)

/**
 * The only texts SMS and Viber carry (AF21). [render] fills `{{name}}` placeholders; a template can only use
 * [ALLOWED_PARAMS], all of them given, nothing else, so no text can carry a name, an amount or a message.
 */
class TextTemplates(
    private val templates: Map<String, TextTemplate>,
) {
    init {
        templates.values.forEach { template ->
            require(template.params.all { it in ALLOWED_PARAMS }) { "text ${template.name}: only ${ALLOWED_PARAMS.sorted()} are allowed" }
            template.bodies.forEach { (locale, body) ->
                val used = placeholders(body)
                require(used == template.params) {
                    "text ${template.name} (${locale.code}): placeholders $used, declared ${template.params}"
                }
            }
        }
    }

    val all: Collection<TextTemplate> get() = templates.values

    fun find(name: String): TextTemplate? = templates[name]

    /** The text of [name] in [locale] with [params]; refuses (null) a template, use or set of params that does not fit. */
    fun render(
        name: String,
        use: TextUse,
        locale: TemplateLocale,
        params: Map<String, String>,
    ): String? {
        val template = templates[name]?.takeIf { it.use == use && it.params == params.keys } ?: return null
        val body = template.bodies[locale] ?: return null
        return params.entries.fold(body) { text, (key, value) -> text.replace("{{$key}}", value) }
    }

    companion object {
        /** The only placeholders a text may have: the link into the app and a one-time code. */
        val ALLOWED_PARAMS = setOf("link", "code")

        /** The template every catalogue notice uses on SMS and Viber. */
        const val NOTICE = "notice"

        private val PLACEHOLDER = Regex("\\{\\{\\s*([^}]*?)\\s*}}")

        fun placeholders(body: String): Set<String> = PLACEHOLDER.findAll(body).map { it.groupValues[1] }.toSet()
    }
}

/** What one sent text used: the channel it actually went by and how many parts the provider bills. */
data class TextUsage(
    val channel: Channel,
    val segments: Int,
)

/** SMS parts as carriers count them: GSM-7 (160 characters, 153 per part) or, with any other character, UCS-2 (70, 67). */
object TextSegments {
    private const val GSM_SINGLE = 160
    private const val GSM_PART = 153
    private const val UCS_SINGLE = 70
    private const val UCS_PART = 67
    private const val GSM_BASIC =
        "@£\$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ !\"#¤%&'()*+,-./0123456789:;<=>?¡" +
            "ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÑÜ§¿abcdefghijklmnopqrstuvwxyzäöñüà"

    fun of(
        channel: Channel,
        text: String,
    ): Int {
        if (channel != Channel.SMS) return 1
        val gsm = text.all { it in GSM_BASIC }
        val (single, part) = if (gsm) GSM_SINGLE to GSM_PART else UCS_SINGLE to UCS_PART
        return if (text.length <= single) 1 else (text.length + part - 1) / part
    }
}

/** A provider-neutral inbound text event (AF21 webhook): only `stop` changes anything. Never printed with its number. */
data class TextEvent(
    val eventId: String,
    val type: String,
    val phone: String,
) {
    override fun toString(): String = "TextEvent(eventId=$eventId, type=$type)"

    companion object {
        const val STOP = "stop"
    }
}

/** `notify.sms.requested` as read (AF21): a command template, its params, and the number used to deliver only. */
data class TextCommand(
    val messageId: String,
    val template: String,
    val locale: TemplateLocale,
    val userId: UUID,
    val phone: String,
    val params: Map<String, String>,
) {
    override fun toString(): String = "TextCommand(messageId=$messageId, template=$template)"
}

/** Keyed hash of a phone number (HMAC-SHA256 under `NOTIFICATION_ADDRESS_HASH_KEY`); [available] false without a key. */
interface PhoneHasher {
    val available: Boolean

    fun hash(phone: String): String
}

/** Records what a sent text cost, for the firm it belongs to ([firmId] null: a person's own message). */
fun interface TextCostRecorder {
    fun record(
        firmId: UUID?,
        usage: TextUsage,
    )

    companion object {
        val NONE = TextCostRecorder { _, _ -> }
    }
}

/** One month's texts of one channel for a firm: counts and money only. */
data class TextCostLine(
    val channel: Channel,
    val messages: Int,
    val segments: Int,
    val amount: BigDecimal,
    val currency: String,
)

/** A firm's text costs of one month (Europe/Sofia) from [from] to [until]. */
data class TextCostSummary(
    val month: String,
    val from: Instant,
    val until: Instant,
    val lines: List<TextCostLine>,
)

/** The text settings of one account: the Viber opt-in and whether its verified number asked to stop. */
data class TextSettings(
    val viberOptIn: Boolean,
    val stopped: Boolean,
    val hasPhone: Boolean,
)

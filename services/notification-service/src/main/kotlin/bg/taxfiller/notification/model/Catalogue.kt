package bg.taxfiller.notification.model

/** The ways a notice can reach a person. [interrupts]: the channel buzzes a phone, so quiet hours hold it back. */
enum class Channel(
    val code: String,
    val interrupts: Boolean,
) {
    EMAIL("email", false),
    PUSH("push", true),
    SMS("sms", true),
    VIBER("viber", true),
    IN_APP("in_app", false),
    ;

    companion object {
        fun fromCode(code: String): Channel? = entries.firstOrNull { it.code == code }
    }
}

/**
 * Who a catalogue key is for: a firm member (firm workspace), a client's portal contact, or a person's own account
 * (O05: events of the individual accountant network such as "your document was read"; no firm, so no firm defaults,
 * mutes or "urgent only").
 */
enum class Audience(
    val code: String,
) {
    MEMBER("member"),
    CONTACT("contact"),
    ACCOUNT("account"),
    ;

    companion object {
        fun fromCode(code: String): Audience? = entries.firstOrNull { it.code == code }
    }
}

/** Which tab of the firm's Updates a member notice is listed under besides All (AF45). */
enum class UpdateAudience(
    val code: String,
) {
    TEAM("team"),
    CLIENTS("clients"),
    ;

    companion object {
        fun fromCode(code: String): UpdateAudience? = entries.firstOrNull { it.code == code }
    }
}

/** Title and body of one notice in one language: fixed text, nothing personal. */
data class NoticeText(
    val title: String,
    val body: String,
)

/** One key of the catalogue: audience, allowed channels with their default, link and text. */
data class CatalogueEntry(
    val key: String,
    val audience: Audience,
    val label: Map<TemplateLocale, String>,
    val defaults: Map<Channel, Boolean>,
    val locked: Boolean,
    val link: String,
    val texts: Map<TemplateLocale, NoticeText>,
    /** AF20: `urgent: true` in the catalogue. Together with [locked] (security notices) it makes the entry [isUrgent]. */
    val urgent: Boolean = false,
    /** AF20: `mention: true` in the catalogue: the notice is about the person themselves (a mention). */
    val mention: Boolean = false,
    /**
     * V27: `restricted: true` in the catalogue. The command must declare its recipients' audience
     * (`recipientAudience`) and it must be [audience]; one that declares none is refused while
     * `notifications.audience_strict` is on (today the `compliance.*` keys: no tipping-off).
     */
    val restricted: Boolean = false,
    /**
     * V48: `always: true` in the catalogue, only together with [locked]: sent also while `firm.notifications` is off for the
     * firm, because something the person has a right to hear of would otherwise be lost without a trace.
     */
    val always: Boolean = false,
    /** AF45: `updates: team|clients` in the catalogue; null for a key listed under All only. */
    val updateAudience: UpdateAudience? = null,
) {
    fun allows(channel: Channel): Boolean = channel in defaults

    /** Urgent or security: kept by "urgent only", never gathered into a digest, and it passes a mute. */
    val isUrgent: Boolean get() = locked || urgent

    /** A mute of a client or thread does not stop it: urgent and security notices and mentions of the person. */
    val breaksMute: Boolean get() = isUrgent || mention

    /** The `{name}` placeholders of [link]: refs the command must carry for the link to point at the record. */
    fun linkRefs(): List<String> = LINK_REF.findAll(link).map { it.groupValues[1] }.toList()

    /**
     * The app paths of [link] in order of preference: `a/{x} | b/{y} | c` lists alternatives, the first whose refs the
     * command carries is used, none of them sends the person to the audience home.
     */
    fun linkOptions(): List<String> = link.split(LINK_SEPARATOR).map { it.trim() }

    companion object {
        const val LINK_SEPARATOR = '|'
        val LINK_REF = Regex("""\{([A-Za-z][A-Za-z0-9]*)}""")
    }
}

/** Every key services may send, plus the shared parts: each audience's home path and the e-mail button label. */
data class Catalogue(
    val entries: Map<String, CatalogueEntry>,
    val home: Map<Audience, String>,
    val button: Map<TemplateLocale, String>,
) {
    fun find(key: String): CatalogueEntry? = entries[key]
}

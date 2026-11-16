package bg.taxfiller.flags.model

import java.time.LocalDate

/** The two kinds of flag: on/off, and one of a few named values. */
enum class FlagType(
    val code: String,
) {
    BOOLEAN("boolean"),
    VARIANT("variant"),
    ;

    companion object {
        fun fromCode(code: String): FlagType? = entries.firstOrNull { it.code == code }
    }
}

/** A flag as written in flags/registry.yaml. [default] is a Boolean or, for a variant flag, one of [variants]. */
data class FlagDefinition(
    val key: String,
    val description: String,
    val owner: String,
    val type: FlagType,
    val default: Any,
    val client: Boolean,
    val removeBy: LocalDate,
    val variants: List<String> = emptyList(),
)

/**
 * Targeting for one flag in one environment. A subject matches when [everyone] is set, when it is in
 * [allowList], when one of its roles is in [roles], or when its bucket is below [percentage].
 */
data class FlagRule(
    val everyone: Boolean = false,
    val percentage: Int? = null,
    val allowList: Set<String> = emptySet(),
    val roles: Set<String> = emptySet(),
    /** Variant flags only: the value a matching subject gets. */
    val variant: String? = null,
)

/** Who is asking. A null [subject] is an anonymous caller: only `everyone` can match it. */
data class EvalContext(
    val subject: String?,
    val roles: Set<String> = emptySet(),
)

/** A flag with its override for the snapshot's environment, if any. */
data class FlagState(
    val definition: FlagDefinition,
    val rule: FlagRule?,
)

/** What a reader holds: every registry flag, its override and the store revision the values came from. */
data class FlagSnapshot(
    val environment: String,
    val revision: Long,
    val flags: List<FlagState>,
) {
    private val byKey: Map<String, FlagState> = flags.associateBy { it.definition.key }

    fun find(key: String): FlagState? = byKey[key]
}

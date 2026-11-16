package bg.taxfiller.flags.evaluation

import bg.taxfiller.flags.model.EvalContext
import bg.taxfiller.flags.model.FlagDefinition
import bg.taxfiller.flags.model.FlagRule
import bg.taxfiller.flags.model.FlagType
import java.nio.ByteBuffer
import java.security.MessageDigest

/** The stable rollout bucket (0 to 99) of a subject for a flag; the same subject stays in the same bucket. */
object Bucketing {
    private const val BUCKETS = 100
    private const val UINT_MASK = 0xFFFFFFFFL

    /** First four bytes of sha256("flagKey:subject") as an unsigned big-endian number, modulo 100. */
    fun bucket(
        flagKey: String,
        subject: String,
    ): Int {
        val digest = MessageDigest.getInstance("SHA-256").digest("$flagKey:$subject".toByteArray(Charsets.UTF_8))
        return ((ByteBuffer.wrap(digest, 0, Int.SIZE_BYTES).int.toLong() and UINT_MASK) % BUCKETS).toInt()
    }
}

/**
 * Pure flag evaluation, shared by admin-service and every reader so they cannot diverge. packages/flags
 * ports the same rules; flags/test-vectors.json is run against both.
 *
 * No rule: the registry default. With a rule, a boolean flag is on when the subject matches and off
 * otherwise; a variant flag gives the rule's variant when the subject matches and the default otherwise.
 */
object FlagEvaluator {
    fun evaluate(
        definition: FlagDefinition,
        rule: FlagRule?,
        context: EvalContext,
    ): Any {
        if (rule == null) return definition.default
        val matched = matches(definition.key, rule, context)
        return when (definition.type) {
            FlagType.BOOLEAN -> matched
            FlagType.VARIANT -> if (matched) rule.variant ?: definition.default else definition.default
        }
    }

    fun matches(
        flagKey: String,
        rule: FlagRule,
        context: EvalContext,
    ): Boolean =
        rule.everyone ||
            (context.subject != null && context.subject in rule.allowList) ||
            context.roles.any { it in rule.roles } ||
            inRollout(flagKey, rule.percentage, context.subject)

    private fun inRollout(
        flagKey: String,
        percentage: Int?,
        subject: String?,
    ): Boolean = percentage != null && subject != null && Bucketing.bucket(flagKey, subject) < percentage
}

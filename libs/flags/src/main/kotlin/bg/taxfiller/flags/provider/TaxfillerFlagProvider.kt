package bg.taxfiller.flags.provider

import bg.taxfiller.flags.evaluation.FlagEvaluator
import bg.taxfiller.flags.model.EvalContext
import bg.taxfiller.flags.model.FlagType
import bg.taxfiller.flags.store.FlagSnapshotStore
import dev.openfeature.sdk.ErrorCode
import dev.openfeature.sdk.EvaluationContext
import dev.openfeature.sdk.FeatureProvider
import dev.openfeature.sdk.Metadata
import dev.openfeature.sdk.ProviderEvaluation
import dev.openfeature.sdk.Reason
import dev.openfeature.sdk.Value

/**
 * The OpenFeature provider over the local snapshot. The targeting key is the subject id and the
 * context attribute `roles` (a list of strings) carries the roles. Evaluation is local and pure.
 */
class TaxfillerFlagProvider(
    private val store: FlagSnapshotStore,
) : FeatureProvider {
    override fun getMetadata(): Metadata = Metadata { NAME }

    override fun getBooleanEvaluation(
        key: String,
        defaultValue: Boolean,
        ctx: EvaluationContext?,
    ): ProviderEvaluation<Boolean> = evaluate(key, FlagType.BOOLEAN, defaultValue, ctx)

    override fun getStringEvaluation(
        key: String,
        defaultValue: String,
        ctx: EvaluationContext?,
    ): ProviderEvaluation<String> = evaluate(key, FlagType.VARIANT, defaultValue, ctx)

    override fun getIntegerEvaluation(
        key: String,
        defaultValue: Int,
        ctx: EvaluationContext?,
    ): ProviderEvaluation<Int> = failure(defaultValue, ErrorCode.TYPE_MISMATCH, ONLY_TWO_TYPES)

    override fun getDoubleEvaluation(
        key: String,
        defaultValue: Double,
        ctx: EvaluationContext?,
    ): ProviderEvaluation<Double> = failure(defaultValue, ErrorCode.TYPE_MISMATCH, ONLY_TWO_TYPES)

    override fun getObjectEvaluation(
        key: String,
        defaultValue: Value,
        ctx: EvaluationContext?,
    ): ProviderEvaluation<Value> = failure(defaultValue, ErrorCode.TYPE_MISMATCH, ONLY_TWO_TYPES)

    @Suppress("UNCHECKED_CAST")
    private fun <T> evaluate(
        key: String,
        type: FlagType,
        defaultValue: T,
        ctx: EvaluationContext?,
    ): ProviderEvaluation<T> {
        val state = store.current().find(key) ?: return failure(defaultValue, ErrorCode.FLAG_NOT_FOUND, "no such flag")
        if (state.definition.type !=
            type
        ) {
            return failure(defaultValue, ErrorCode.TYPE_MISMATCH, "flag is a ${state.definition.type.code} flag")
        }
        val value = FlagEvaluator.evaluate(state.definition, state.rule, context(ctx))
        val reason = if (state.rule == null) Reason.DEFAULT else Reason.TARGETING_MATCH
        return ProviderEvaluation
            .builder<T>()
            .value(value as T)
            .reason(reason.toString())
            .variant(value.toString())
            .build()
    }

    private fun context(ctx: EvaluationContext?): EvalContext {
        val roles =
            ctx
                ?.getValue(ROLES)
                ?.asList()
                ?.mapNotNull { it.asString() }
                ?.toSet()
                .orEmpty()
        return EvalContext(ctx?.targetingKey?.takeIf { it.isNotBlank() }, roles)
    }

    private fun <T> failure(
        defaultValue: T,
        code: ErrorCode,
        message: String,
    ): ProviderEvaluation<T> =
        ProviderEvaluation
            .builder<T>()
            .value(defaultValue)
            .reason(Reason.ERROR.toString())
            .errorCode(code)
            .errorMessage(message)
            .build()

    companion object {
        const val NAME = "taxfiller-flags"
        const val ROLES = "roles"
        private const val ONLY_TWO_TYPES = "only boolean and string flags exist"
    }
}

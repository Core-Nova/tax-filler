package bg.taxfiller.admin.service

import bg.taxfiller.admin.mapper.FlagEntityMapper
import bg.taxfiller.admin.model.FlagChange
import bg.taxfiller.admin.model.FlagListing
import bg.taxfiller.admin.repository.FlagHistoryReader
import bg.taxfiller.flags.evaluation.FlagEvaluator
import bg.taxfiller.flags.model.EvalContext
import bg.taxfiller.flags.model.FlagDefinition
import bg.taxfiller.flags.model.FlagRule
import bg.taxfiller.flags.model.FlagSnapshot
import bg.taxfiller.messaging.FlagsChanged
import bg.taxfiller.security.Principal
import bg.taxfiller.web.NotFoundException
import org.slf4j.LoggerFactory

/** Tells the rest of the system that a flag changed. Delivery problems never fail the change. */
fun interface FlagChangePublisher {
    fun publish(event: FlagsChanged)
}

/** The snapshot other services read; only for callers holding the `flags:read` scope. */
class FlagSnapshotService(
    private val gate: FlagRequestGate,
    private val loader: FlagStateLoader,
) {
    fun snapshot(
        principal: Principal,
        environment: String?,
    ): FlagSnapshot {
        gate.requireSnapshotReader(principal)
        return loader.snapshot(gate.environment(environment))
    }
}

/** The admin panel's view: list, change, history and a dry-run evaluation. Everything needs ADMIN. */
class FlagAdminService(
    private val gate: FlagRequestGate,
    private val loader: FlagStateLoader,
    private val admin: FlagChangeCommands,
    private val history: FlagHistoryReader,
    private val mapper: FlagEntityMapper,
) {
    fun list(
        principal: Principal,
        environment: String?,
    ): Pair<String, List<FlagListing>> {
        gate.requireAdmin(principal)
        val env = gate.environment(environment)
        val overrides = loader.overrides(env)
        val listings =
            loader.definitions().map {
                val override = overrides[it.key]
                FlagListing(it, override, FlagEvaluator.evaluate(it, override?.rule, ANONYMOUS))
            }
        return env to listings
    }

    fun update(
        principal: Principal,
        flagKey: String,
        environment: String?,
        rule: FlagRule,
    ) {
        gate.requireAdmin(principal)
        admin.change(definition(flagKey), gate.environment(environment), principal.auditActor, rule)
    }

    fun history(
        principal: Principal,
        flagKey: String,
        environment: String?,
    ): List<FlagChange> {
        gate.requireAdmin(principal)
        val key = definition(flagKey).key
        return history.forFlag(key, gate.environment(environment), HISTORY_LIMIT).map(mapper::toChange)
    }

    /** What this subject would get right now, using the same evaluator the readers use. */
    fun evaluate(
        principal: Principal,
        flagKey: String,
        environment: String?,
        context: EvalContext,
    ): Pair<String, Any> {
        gate.requireAdmin(principal)
        val definition = definition(flagKey)
        val env = gate.environment(environment)
        return env to FlagEvaluator.evaluate(definition, loader.overrides(env)[definition.key]?.rule, context)
    }

    private fun definition(flagKey: String): FlagDefinition = loader.find(flagKey) ?: throw NotFoundException("flag_not_found")

    private companion object {
        val ANONYMOUS = EvalContext(subject = null)
        const val HISTORY_LIMIT = 100
    }
}

/** Validates, stores and announces one change; the audit line carries no personal data. */
class FlagChangeCommands(
    private val validator: RuleValidator,
    private val recorder: FlagChangeRecorder,
    private val publisher: FlagChangePublisher,
) {
    private val log = LoggerFactory.getLogger(FlagChangeCommands::class.java)

    fun change(
        definition: FlagDefinition,
        environment: String,
        actor: String,
        rule: FlagRule,
    ) {
        validator.validate(definition, rule)
        val recorded = recorder.record(PendingChange(definition.key, environment, actor), rule)
        log.info(
            "flag changed key={} environment={} actor={} everyone={} percentage={} allowListSize={} roles={} revision={}",
            definition.key,
            environment,
            actor,
            rule.everyone,
            rule.percentage,
            rule.allowList.size,
            rule.roles.sorted(),
            recorded.revision,
        )
        publisher.publish(FlagsChanged(definition.key, environment, recorded.revision))
    }
}

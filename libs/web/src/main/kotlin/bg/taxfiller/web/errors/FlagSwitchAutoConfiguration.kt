package bg.taxfiller.web.errors

import bg.taxfiller.flags.provider.TaxfillerFlagProvider
import bg.taxfiller.flags.store.FlagSnapshotStore
import dev.openfeature.sdk.ImmutableContext
import org.springframework.beans.factory.ObjectProvider
import org.springframework.boot.autoconfigure.AutoConfiguration
import org.springframework.boot.autoconfigure.condition.ConditionalOnClass
import org.springframework.boot.autoconfigure.condition.ConditionalOnMissingBean
import org.springframework.context.annotation.Bean

/**
 * `ops.error_reporting` through the service's flag client: the OpenFeature provider of libs/flags over the service's
 * [FlagSnapshotStore] bean, evaluated at every report with no subject (the flag is for the whole service). No store
 * bean, or an evaluation that fails: off.
 */
class FlagErrorReportingSwitch(
    private val store: ObjectProvider<FlagSnapshotStore>,
) : ErrorReportingSwitch {
    override fun enabled(): Boolean {
        val snapshot = store.getIfUnique() ?: return false
        return runCatching {
            TaxfillerFlagProvider(snapshot).getBooleanEvaluation(ErrorReportingSwitch.FLAG, false, ImmutableContext()).value
        }.getOrDefault(false)
    }
}

/** Present only where libs/flags is on the class path (it is a compile-only dependency of this library). */
@AutoConfiguration(before = [ErrorReportingAutoConfiguration::class])
@ConditionalOnClass(name = ["bg.taxfiller.flags.store.FlagSnapshotStore", "dev.openfeature.sdk.ImmutableContext"])
class FlagSwitchAutoConfiguration {
    @Bean
    @ConditionalOnMissingBean
    fun errorReportingSwitch(store: ObjectProvider<FlagSnapshotStore>): ErrorReportingSwitch = FlagErrorReportingSwitch(store)
}

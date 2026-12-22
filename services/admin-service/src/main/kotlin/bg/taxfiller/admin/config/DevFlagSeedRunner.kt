package bg.taxfiller.admin.config

import bg.taxfiller.admin.service.DevFlagSeeder
import org.slf4j.LoggerFactory
import org.springframework.boot.ApplicationArguments
import org.springframework.boot.ApplicationRunner
import org.springframework.context.annotation.Profile
import org.springframework.stereotype.Component

/**
 * Development only (profiles dev and local, like identity's DevSeedRunner): at start, switches on for everyone the
 * flags `taxfiller.admin.dev-flags.turn-on` names in the served environment, where they have no override yet
 * (`pnpm dev:stack -- --e2e` sets `client`: every client flag). Refuses the environment `prod` whatever the profile.
 * Logs flag keys and counts only.
 */
@Component
@Profile("dev", "local")
class DevFlagSeedRunner(
    private val seeder: DevFlagSeeder,
    private val props: AdminProperties,
) : ApplicationRunner {
    private val log = LoggerFactory.getLogger(DevFlagSeedRunner::class.java)

    override fun run(args: ApplicationArguments) {
        val settings = props.devFlags
        if (settings.turnOn.none { it.isNotBlank() }) return
        if (props.environment == PROD) {
            log.warn("development flag seed refused in environment {}", props.environment)
            return
        }
        val result = seeder.seed(props.environment, settings.turnOn, settings.except)
        log.info(
            "development flags environment={} turnedOn={} keptOverride={} unknown={}",
            props.environment,
            result.turnedOn,
            result.kept,
            result.unknown,
        )
    }

    private companion object {
        const val PROD = "prod"
    }
}

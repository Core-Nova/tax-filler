package bg.taxfiller.web.database

import org.springframework.boot.SpringApplication
import org.springframework.boot.env.EnvironmentPostProcessor
import org.springframework.core.Ordered
import org.springframework.core.env.ConfigurableEnvironment
import org.springframework.core.env.MapPropertySource

/**
 * The database pool of every service. HikariCP's own default keeps 10 connections open per copy: fourteen services with
 * two or three copies ask for more than PostgreSQL gives, and whoever comes last is refused. So each copy keeps one
 * connection open, opens at most five and closes the extra ones after two quiet minutes. A request that finds none free
 * fails after 5 seconds: below the ack wait of an event (30 s), so a waiting handler never has its message handed to
 * another copy.
 *
 * Defaults of the lowest priority: a service or its deployment may set `spring.datasource.hikari.*`. The sum over all
 * services is checked against `max_connections` by scripts/db-connections.test.mjs, which reads the pool size here.
 */
class DatabasePoolEnvironment :
    EnvironmentPostProcessor,
    Ordered {
    override fun getOrder(): Int = Ordered.LOWEST_PRECEDENCE

    override fun postProcessEnvironment(
        environment: ConfigurableEnvironment,
        application: SpringApplication,
    ) {
        environment.propertySources.addLast(MapPropertySource(SOURCE, DEFAULTS))
    }

    companion object {
        const val SOURCE = "taxfillerDatabasePoolDefaults"

        val DEFAULTS: Map<String, Any> =
            mapOf(
                "spring.datasource.hikari.maximum-pool-size" to "5",
                "spring.datasource.hikari.minimum-idle" to "1",
                "spring.datasource.hikari.idle-timeout" to "120000",
                "spring.datasource.hikari.connection-timeout" to "5000",
            )
    }
}

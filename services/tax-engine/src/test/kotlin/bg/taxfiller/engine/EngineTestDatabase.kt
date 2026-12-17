package bg.taxfiller.engine

import org.springframework.boot.SpringApplication
import org.springframework.boot.env.EnvironmentPostProcessor
import org.springframework.core.env.ConfigurableEnvironment
import org.springframework.core.env.MapPropertySource
import java.sql.DriverManager

/**
 * Throwaway schemas in the PostgreSQL started by `pnpm infra:up` (database `engine`, CY07), dropped when the JVM ends.
 * [shared] serves every test context that does not ask for its own; a test that changes the registry's rows (statuses
 * of BG 2026) takes a [fresh] one, so other tests keep seeing the image packs open.
 */
object EngineTestDatabase {
    private const val BASE = "jdbc:postgresql://localhost:5432/engine"
    private const val USER = "engine_svc"
    private const val PASSWORD = "dev-service"

    val shared: String by lazy { fresh() }

    /** Creates a new schema and returns its name. */
    fun fresh(): String {
        val schema = "test_" + System.nanoTime().toString(36)
        DriverManager.getConnection(BASE, USER, PASSWORD).use { c -> c.createStatement().use { it.execute("create schema \"$schema\"") } }
        Runtime.getRuntime().addShutdownHook(
            Thread {
                runCatching {
                    DriverManager.getConnection(BASE, USER, PASSWORD).use { c ->
                        c.createStatement().use { it.execute("drop schema if exists \"$schema\" cascade") }
                    }
                }
            },
        )
        return schema
    }

    fun url(schema: String): String = "$BASE?currentSchema=$schema"
}

/**
 * Points every test context at [EngineTestDatabase.shared] and switches the outbox relay off (no NATS in tests). A test
 * class's `@DynamicPropertySource` wins over these values. Registered in `META-INF/spring.factories` (test resources).
 */
class EngineTestEnvironment : EnvironmentPostProcessor {
    override fun postProcessEnvironment(
        environment: ConfigurableEnvironment,
        application: SpringApplication,
    ) {
        val schema = EngineTestDatabase.shared
        val values =
            mapOf(
                "spring.datasource.url" to EngineTestDatabase.url(schema),
                "spring.flyway.default-schema" to schema,
                "taxfiller.engine.registry.outbox.relay-enabled" to "false",
            )
        environment.propertySources.addFirst(MapPropertySource("engine-test-database", values))
    }
}

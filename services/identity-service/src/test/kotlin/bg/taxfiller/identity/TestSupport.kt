package bg.taxfiller.identity

import org.springframework.boot.test.context.TestConfiguration
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Primary
import java.sql.DriverManager
import java.util.concurrent.CopyOnWriteArrayList

/**
 * Tests run against the PostgreSQL started by `pnpm infra:up`, each JVM in its own throwaway
 * schema. Testcontainers is not used: this machine has no Docker engine on the Windows side.
 */
object TestDatabase {
    private const val BASE = "jdbc:postgresql://localhost:5432/identity"
    private const val USER = "identity_svc"
    private const val PASSWORD = "dev-service"

    val schema: String = "test_" + System.nanoTime().toString(36)

    val url: String by lazy {
        DriverManager.getConnection(BASE, USER, PASSWORD).use { c ->
            c.createStatement().use { it.execute("create schema \"$schema\"") }
        }
        Runtime.getRuntime().addShutdownHook(
            Thread {
                runCatching {
                    DriverManager.getConnection(BASE, USER, PASSWORD).use { c ->
                        c.createStatement().use { it.execute("drop schema if exists \"$schema\" cascade") }
                    }
                }
            },
        )
        "$BASE?currentSchema=$schema"
    }
}

/** Captures account emails instead of sending them. */
class CapturingMailer : Mailer {
    data class Sent(
        val email: String,
        val link: String,
    )

    val sent = CopyOnWriteArrayList<Sent>()

    override fun sendVerification(
        email: String,
        link: String,
    ) {
        sent.add(Sent(email, link))
    }

    fun tokenFor(email: String): String =
        sent
            .last { it.email == email }
            .link
            .substringAfter("token=")
}

@TestConfiguration
class TestBeans {
    @Bean
    @Primary
    fun capturingMailer(): CapturingMailer = CapturingMailer()
}

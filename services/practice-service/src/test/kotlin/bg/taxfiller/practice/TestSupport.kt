package bg.taxfiller.practice

import bg.taxfiller.practice.model.IdentityUnavailableException
import bg.taxfiller.practice.model.PortalInvitations
import bg.taxfiller.practice.model.SelfSignupDetails
import bg.taxfiller.practice.model.SelfSignupUnavailableException
import bg.taxfiller.practice.model.SelfSignups
import bg.taxfiller.security.TestTokens
import bg.taxfiller.security.TokenVerifier
import org.springframework.boot.test.context.TestConfiguration
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Primary
import org.springframework.test.context.DynamicPropertyRegistry
import java.sql.DriverManager
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.CopyOnWriteArrayList

/**
 * Tests run against the PostgreSQL started by `pnpm infra:up` (database `practice`, created on an older volume by
 * `pnpm vm vm-service-db.sh practice`), each JVM in its own throwaway schema. Testcontainers is not used: this
 * machine has no Docker engine on the Windows side.
 */
object TestDatabase {
    private const val BASE = "jdbc:postgresql://localhost:5432/practice"
    private const val USER = "practice_svc"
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

fun databaseProperties(registry: DynamicPropertyRegistry) {
    registry.add("spring.datasource.url") { TestDatabase.url }
    registry.add("spring.flyway.default-schema") { TestDatabase.schema }
}

/** The test application: NATS consumers and the relay off (tests drive them), the service's flag on. */
const val CONSUMERS_OFF = "taxfiller.practice.consumers-enabled=false"
const val RELAY_OFF = "taxfiller.practice.outbox.relay-enabled=false"
const val PRACTICE_ON =
    "taxfiller.practice.flags.enabled=firm.practice,firm.crm,firm.service_catalogue,firm.authorities,firm.proposals,firm.data_protection,firm.portal_branding"

/** AF56, AF59, AF62: the individual client journey on as well (its own Spring context). */
const val JOURNEY_ON = "$PRACTICE_ON,portal.public_page,portal.self_signup,portal.journey"

/** The e-signature callback key of the tests (made up; production reads it from a secret). */
const val ESIGN_KEY = "test-only-callback-key"
const val ESIGN_ON = "taxfiller.practice.esign.callback-secret=$ESIGN_KEY"

/** Stands in for identity-service: keeps what practice asked for, and can be unreachable. */
class FakePortalInvitations : PortalInvitations {
    data class Asked(
        val portalAccessId: UUID,
        val email: String,
        val bearerToken: String?,
        val invitationId: UUID,
    )

    val asked = CopyOnWriteArrayList<Asked>()

    @Volatile
    var down = false

    override fun invite(
        portalAccessId: UUID,
        email: String,
        bearerToken: String?,
    ): UUID {
        if (down) throw IdentityUnavailableException()
        val invitation = Asked(portalAccessId, email, bearerToken, UUID.randomUUID())
        asked.add(invitation)
        return invitation.invitationId
    }

    fun lastFor(portalAccessId: String): Asked = asked.last { it.portalAccessId.toString() == portalAccessId }
}

/**
 * Stands in for identity-service's sign-up read (AF56): the sign-ups it knows, and whether it answers at all. Made-up
 * names and addresses only.
 */
class FakeSelfSignups : SelfSignups {
    val known = ConcurrentHashMap<UUID, SelfSignupDetails>()
    val asked = CopyOnWriteArrayList<UUID>()

    @Volatile var down = false

    override fun read(signupId: UUID): SelfSignupDetails? {
        asked += signupId
        if (down) throw SelfSignupUnavailableException("unreachable")
        return known[signupId]
    }
}

@TestConfiguration
class TestBeans {
    @Bean
    @Primary
    fun fakeSelfSignups(): FakeSelfSignups = FakeSelfSignups()

    @Bean
    fun testTokens() = TestTokens()

    @Bean
    fun tokenVerifier(tokens: TestTokens): TokenVerifier = tokens.verifier("practice-service")

    @Bean
    @Primary
    fun fakePortalInvitations(): FakePortalInvitations = FakePortalInvitations()
}

/** Synthetic ids only: a random UUID, never a real identifier. */
fun someone(): String = UUID.randomUUID().toString()

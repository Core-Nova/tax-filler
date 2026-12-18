package bg.taxfiller.identity

import bg.taxfiller.identity.config.IdentityProperties
import bg.taxfiller.identity.config.SigningKeyConfig
import bg.taxfiller.identity.config.SpringTransactionRunner
import bg.taxfiller.identity.model.RotationPolicy
import bg.taxfiller.identity.repository.SigningKeyRepository
import bg.taxfiller.identity.service.AesGcmKeyWrapper
import bg.taxfiller.identity.service.KeyWrapException
import bg.taxfiller.identity.service.RsaSigningKeyGenerator
import bg.taxfiller.identity.service.SigningKeyService
import io.kotest.assertions.throwables.shouldThrow
import io.kotest.matchers.collections.shouldContainExactlyInAnyOrder
import io.kotest.matchers.shouldBe
import io.kotest.matchers.shouldNotBe
import io.kotest.matchers.string.shouldContain
import io.kotest.matchers.string.shouldNotContain
import org.flywaydb.core.Flyway
import org.junit.jupiter.api.Test
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.jdbc.datasource.DataSourceTransactionManager
import org.springframework.jdbc.datasource.DriverManagerDataSource
import org.springframework.transaction.support.TransactionTemplate
import java.security.SecureRandom
import java.time.Duration
import java.util.concurrent.CyclicBarrier
import java.util.concurrent.Executors
import javax.sql.DataSource

/**
 * D08: the life of the signing keys against a real PostgreSQL, in a schema of its own so that moving the clock
 * and rotating keys cannot touch the keys the other tests sign with. "Replicas" are several [SigningKeyService]
 * objects on one database, each with its own connections, as two pods are.
 */
class SigningKeyServiceTest {
    private val policy = RotationPolicy(Duration.ofDays(30), Duration.ofHours(1), Duration.ofHours(2))

    // whole milliseconds: the database keeps microseconds and rounds, which would move a boundary by a hair
    private val clock =
        MutableClock(
            java.time.Instant
                .now()
                .truncatedTo(java.time.temporal.ChronoUnit.MILLIS),
        )
    private val kek = ByteArray(32).also(SecureRandom()::nextBytes)

    private fun freshDatabase(): DataSource {
        val schema = "keys_" + System.nanoTime().toString(36)
        val base = "jdbc:postgresql://localhost:5432/identity"
        val admin = DriverManagerDataSource(base, "identity_svc", "dev-service")
        admin.connection.use { c -> c.createStatement().use { it.execute("create schema \"$schema\"") } }
        val ds = DriverManagerDataSource("$base?currentSchema=$schema", "identity_svc", "dev-service")
        Flyway
            .configure()
            .dataSource(ds)
            .defaultSchema(schema)
            .locations("classpath:db/migration")
            .load()
            .migrate()
        Runtime.getRuntime().addShutdownHook(
            Thread {
                runCatching {
                    admin.connection.use { c ->
                        c.createStatement().use { it.execute("drop schema if exists \"$schema\" cascade") }
                    }
                }
            },
        )
        return ds
    }

    private fun replica(
        ds: DataSource,
        wrapperKek: ByteArray = kek,
    ) = SigningKeyService(
        SigningKeyRepository(JdbcClient.create(ds)),
        SpringTransactionRunner(TransactionTemplate(DataSourceTransactionManager(ds))),
        AesGcmKeyWrapper(wrapperKek),
        RsaSigningKeyGenerator(),
        clock,
        policy,
    )

    private fun states(ds: DataSource): Map<String, String> =
        JdbcClient
            .create(ds)
            .sql("select kid, state from signing_key")
            .query { rs, _ -> rs.getString(1) to rs.getString(2) }
            .list()
            .toMap()

    @Test
    fun `the first start creates one active key and later checks change nothing`() {
        val ds = freshDatabase()
        val service = replica(ds)
        service.tick() shouldBe true
        val set = service.load()
        set.published.size shouldBe 1
        set.active!!.keyID shouldBe set.published.single().keyID
        service.tick() shouldBe false
        states(ds).values.toList() shouldBe listOf("active")
    }

    @Test
    fun `a new key is published first, becomes active after the delay, and the old one is retired after the overlap`() {
        val ds = freshDatabase()
        val service = replica(ds)
        service.tick()
        val first = service.load().active!!.keyID

        clock.advance(Duration.ofDays(30).minusMinutes(1))
        service.tick() shouldBe false // the active key is not old enough yet

        clock.advance(Duration.ofMinutes(1))
        service.tick() shouldBe true // rotation is due: the successor is created, published only
        val afterCreate = service.load()
        val second = afterCreate.published.map { it.keyID }.single { it != first }
        afterCreate.active!!.keyID shouldBe first
        afterCreate.published.map { it.keyID } shouldContainExactlyInAnyOrder listOf(first, second)
        states(ds) shouldBe mapOf(first to "active", second to "published")

        clock.advance(Duration.ofMinutes(59))
        service.tick() shouldBe false // still inside the activation delay: everyone can fetch the new key, nobody signs with it
        service.load().active!!.keyID shouldBe first

        clock.advance(Duration.ofMinutes(1))
        service.tick() shouldBe true
        val afterActivate = service.load()
        afterActivate.active!!.keyID shouldBe second
        afterActivate.published.map { it.keyID } shouldContainExactlyInAnyOrder listOf(first, second) // overlap: old tokens still verify

        clock.advance(Duration.ofHours(2).minusSeconds(1))
        service.tick() shouldBe false
        service.load().published.size shouldBe 2

        clock.advance(Duration.ofSeconds(1))
        service.tick() shouldBe true
        service.load().published.map { it.keyID } shouldBe listOf(second)
        states(ds) shouldBe mapOf(first to "retired", second to "active")
        JdbcClient
            .create(ds)
            .sql("select count(*) from signing_key where kid = ? and private_key_enc is null")
            .param(first)
            .query(Int::class.java)
            .single() shouldBe 1 // a retired key keeps no private half

        service.tick() shouldBe false // and the next rotation waits a full period from the activation
        clock.advance(Duration.ofDays(30))
        service.tick() shouldBe true
        states(ds).size shouldBe 3
    }

    @Test
    fun `replicas starting together create one key`() {
        val ds = freshDatabase()
        race(List(4) { replica(ds) })
        states(ds).values.toList() shouldBe listOf("active")
    }

    @Test
    fun `replicas that find a rotation due together create one successor`() {
        val ds = freshDatabase()
        replica(ds).tick()
        clock.advance(Duration.ofDays(31))
        race(List(4) { replica(ds) })
        states(ds).values.sorted() shouldBe listOf("active", "published")
        clock.advance(Duration.ofHours(1))
        race(List(4) { replica(ds) })
        states(ds).values.sorted() shouldBe listOf("active", "published") // one handover: the new key active, the old one waiting to retire
        val service = replica(ds)
        service.load().published.size shouldBe 2
    }

    private fun race(replicas: List<SigningKeyService>) {
        val barrier = CyclicBarrier(replicas.size)
        val pool = Executors.newFixedThreadPool(replicas.size)
        try {
            replicas
                .map { r ->
                    pool.submit {
                        barrier.await()
                        r.tick()
                    }
                }.forEach { it.get() }
        } finally {
            pool.shutdown()
        }
    }

    @Test
    fun `the private key is stored encrypted, bound to its key id, and opens only with the same KEK`() {
        val ds = freshDatabase()
        val service = replica(ds)
        service.tick()
        val jdbc = JdbcClient.create(ds)
        val stored = jdbc.sql("select private_key_enc from signing_key").query(String::class.java).single()
        val kid = jdbc.sql("select kid from signing_key").query(String::class.java).single()
        val wrapper = AesGcmKeyWrapper(kek)
        val pkcs8 = wrapper.unwrap(kid, stored)
        stored shouldNotBe
            java.util.Base64
                .getEncoder()
                .encodeToString(pkcs8)
        shouldThrow<KeyWrapException> { wrapper.unwrap("another-kid", stored) }
        val other = ByteArray(32).also(SecureRandom()::nextBytes)
        shouldThrow<KeyWrapException> { replica(ds, other).load() }.message shouldContain "IDENTITY_SIGNING_KEK"
        jdbc.sql("select public_jwk from signing_key").query(String::class.java).single() shouldNotContain "\"d\""
    }

    @Test
    fun `a replica with another KEK cannot activate a key and so cannot break signing`() {
        val ds = freshDatabase()
        replica(ds).tick()
        clock.advance(Duration.ofDays(31))
        replica(ds).tick() // the successor is published
        clock.advance(Duration.ofHours(1))
        val before = states(ds)
        val stranger = replica(ds, ByteArray(32).also(SecureRandom()::nextBytes))
        shouldThrow<KeyWrapException> { stranger.tick() }
        states(ds) shouldBe before
        replica(ds).tick() shouldBe true // a replica with the right KEK does it
    }

    @Test
    fun `the development KEK is refused behind https and a malformed KEK never starts`() {
        val props = { issuer: String, kek: String ->
            IdentityProperties(
                issuer = issuer,
                audience = "a",
                publicBaseUrl = "http://x",
                clients =
                    IdentityProperties.Clients(
                        IdentityProperties.Client("a"),
                        IdentityProperties.Client("b"),
                        IdentityProperties.Client("c"),
                        IdentityProperties.Client("d"),
                        IdentityProperties.Client("e"),
                    ),
                signing = IdentityProperties.Signing(kek = kek),
            )
        }
        val config = SigningKeyConfig()
        config.keyWrapper(props("http://localhost:8081", IdentityProperties.Signing.DEV_SIGNING_KEK)) shouldNotBe null
        shouldThrow<IllegalStateException> {
            config.keyWrapper(
                props("https://id.example.test", IdentityProperties.Signing.DEV_SIGNING_KEK),
            )
        }.message shouldContain "IDENTITY_SIGNING_KEK"
        shouldThrow<IllegalStateException> { config.keyWrapper(props("https://id.example.test", "not base64 at all!")) }
        shouldThrow<IllegalStateException> { config.keyWrapper(props("https://id.example.test", "c2hvcnQ=")) }
    }
}

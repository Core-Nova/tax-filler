package bg.taxfiller.identity

import bg.taxfiller.identity.repository.JdbcSealedColumnsRepository
import bg.taxfiller.identity.repository.SealedColumnSpecs
import bg.taxfiller.identity.service.AesGcmKeyWrapper
import bg.taxfiller.identity.service.AesGcmSecretCipher
import bg.taxfiller.identity.service.KeyWrapException
import bg.taxfiller.identity.service.KeyWrapper
import bg.taxfiller.identity.service.KeyedKeyWrapper
import bg.taxfiller.identity.service.KeyedSecretCipher
import bg.taxfiller.identity.service.RotatingSealer
import bg.taxfiller.identity.service.SealedColumnReseal
import bg.taxfiller.identity.service.SecretCipher
import bg.taxfiller.messaging.TransactionRunner
import bg.taxfiller.security.envelope.EnvelopeException
import bg.taxfiller.security.envelope.KeyRing
import bg.taxfiller.security.rotation.KeyRotationJob
import io.kotest.assertions.throwables.shouldThrow
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldStartWith
import org.flywaydb.core.Flyway
import org.junit.jupiter.api.Test
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.jdbc.datasource.DataSourceTransactionManager
import org.springframework.jdbc.datasource.DriverManagerDataSource
import org.springframework.transaction.support.TransactionTemplate
import java.sql.Timestamp
import java.time.Instant
import java.util.Base64
import java.util.UUID

/**
 * P07: rotating `IDENTITY_MFA_KEY` and `IDENTITY_SIGNING_KEK` without signing anybody out. On a schema of its own (the
 * real migrations): values written the old way (no key id) → key lists added, a new key active → old values still open
 * → the re-seal job moves them → the old key removed → everything still opens; then a second rotation between ids.
 * Synthetic values only.
 */
class KeyRotationTest {
    private val extra = TestDatabase.extraSchema()
    private val dataSource = DriverManagerDataSource(extra.second, TestDatabase.USER, TestDatabase.PASSWORD)
    private val jdbc: JdbcClient
    private val tx: TransactionRunner
    private val repository: JdbcSealedColumnsRepository

    init {
        Flyway
            .configure()
            .dataSource(extra.second, TestDatabase.USER, TestDatabase.PASSWORD)
            .schemas(extra.first)
            .defaultSchema(extra.first)
            .target("22")
            .load()
            .migrate()
        jdbc = JdbcClient.create(dataSource)
        val template = TransactionTemplate(DataSourceTransactionManager(dataSource))
        tx =
            object : TransactionRunner {
                @Suppress("UNCHECKED_CAST")
                override fun <T> inTransaction(block: () -> T): T = template.execute { block() } as T
            }
        repository = JdbcSealedColumnsRepository(jdbc)
    }

    private val passphrase = "dev-test-passphrase-not-real"

    private fun key(fill: Int) = Base64.getEncoder().encodeToString(ByteArray(32) { fill.toByte() })

    private fun ring(
        spec: String,
        active: String,
    ) = KeyRing.parse(spec, active, "TEST_KEYS")

    private fun mfaJob(cipher: KeyedSecretCipher) =
        KeyRotationJob(
            "identity-service",
            listOf(SealedColumnSpecs.TOTP, SealedColumnSpecs.MANAGED_CLIENT).map {
                SealedColumnReseal(it, repository, { _, value -> cipher.encrypt(cipher.decrypt(value)) }, tx)
            },
            cipher.activeKeyId,
            batch = 1,
        )

    private fun signingJob(wrapper: KeyedKeyWrapper) =
        KeyRotationJob(
            "identity-service",
            listOf(
                SealedColumnReseal(
                    SealedColumnSpecs.SIGNING_KEY,
                    repository,
                    { kid, value -> wrapper.wrap(kid, wrapper.unwrap(kid, value)) },
                    tx,
                ),
            ),
            wrapper.activeKeyId,
            batch = 1,
        )

    @Test
    fun `second-factor secrets and managed clients' fields move from the passphrase to key ids and between ids`() {
        val old: SecretCipher = AesGcmSecretCipher(passphrase)
        val user = account()
        jdbc
            .sql("insert into user_totp (user_id, secret_cipher, created_at) values (?, ?, ?)")
            .params(user, old.encrypt("JBSWY3DPEHPK3PXP"), Timestamp.from(Instant.now()))
            .update()
        val client = managedClient(user, KeyedSecretCipher(null, passphrase), "Example Client", null)

        val toM1 = KeyedSecretCipher(ring("m1:${key(1)}", "m1"), passphrase)
        totp(user, toM1) shouldBe "JBSWY3DPEHPK3PXP"
        val first = mfaJob(toM1)
        first.report().sumOf { it.oldRows } shouldBe 2
        first.resealAll() shouldBe 2
        first.resealAll() shouldBe 0
        first.report().sumOf { it.oldRows } shouldBe 0

        val onlyM1 = KeyedSecretCipher(ring("m1:${key(1)}", "m1"), null)
        totp(user, onlyM1) shouldBe "JBSWY3DPEHPK3PXP"
        label(client, onlyM1) shouldBe "Example Client"
        jdbc.sql("select count(*) from managed_client where email_cipher is null").query(Int::class.java).single() shouldBe 1

        val toM2 = KeyedSecretCipher(ring("m1:${key(1)},m2:${key(2)}", "m2"), null)
        mfaJob(toM2).resealAll() shouldBe 2
        val onlyM2 = KeyedSecretCipher(ring("m2:${key(2)}", "m2"), null)
        totp(user, onlyM2) shouldBe "JBSWY3DPEHPK3PXP"
        label(client, onlyM2) shouldBe "Example Client"
        jdbc.sql("select secret_cipher from user_totp").query(String::class.java).single() shouldStartWith "m2:"
        shouldThrow<EnvelopeException> {
            onlyM1.decrypt(
                jdbc.sql("select secret_cipher from user_totp").query(String::class.java).single(),
            )
        }
    }

    @Test
    fun `signing keys are re-wrapped from the old KEK to KEK ids, and a retired key is left alone`() {
        val material = ByteArray(64) { it.toByte() }
        val legacy: KeyWrapper = AesGcmKeyWrapper(ByteArray(32) { 9 })
        signingKey("rot-a", legacy.wrap("rot-a", material))
        jdbc
            .sql(
                "insert into signing_key (kid, algorithm, state, public_jwk, private_key_enc, created_at, retired_at) " +
                    "values ('rot-old', 'RS256', 'retired', '{}', null, now(), now())",
            ).update()

        val toS1 = KeyedKeyWrapper(ring("s1:${key(5)}", "s1"), legacy)
        toS1.unwrap("rot-a", stored("rot-a")) shouldBe material
        val job = signingJob(toS1)
        job.report().single().rowsByKeyId shouldBe mapOf(RotatingSealer.LEGACY to 1L)
        job.resealAll() shouldBe 1
        job.report().single().rowsByKeyId shouldBe mapOf("s1" to 1L)

        val onlyS1 = KeyedKeyWrapper(ring("s1:${key(5)}", "s1"), null)
        onlyS1.unwrap("rot-a", stored("rot-a")) shouldBe material
        shouldThrow<KeyWrapException> { onlyS1.unwrap("rot-b", stored("rot-a")) }
        jdbc
            .sql(
                "select count(*) from signing_key where kid = 'rot-old' and private_key_enc is null",
            ).query(Int::class.java)
            .single() shouldBe
            1

        signingJob(KeyedKeyWrapper(ring("s1:${key(5)},s2:${key(6)}", "s2"), null)).resealAll() shouldBe 1
        KeyedKeyWrapper(ring("s2:${key(6)}", "s2"), null).unwrap("rot-a", stored("rot-a")) shouldBe material
    }

    @Test
    fun `without key lists nothing changes, and the reserved id is refused`() {
        val user = account()
        val legacy = KeyedSecretCipher(null, passphrase)
        jdbc
            .sql("insert into user_totp (user_id, secret_cipher, created_at) values (?, ?, ?)")
            .params(user, legacy.encrypt("JBSWY3DPEHPK3PXP"), Timestamp.from(Instant.now()))
            .update()

        mfaJob(legacy).resealAll() shouldBe 0
        AesGcmSecretCipher(passphrase).decrypt(jdbc.sql("select secret_cipher from user_totp").query(String::class.java).single()) shouldBe
            "JBSWY3DPEHPK3PXP"
        shouldThrow<IllegalStateException> { KeyedSecretCipher(ring("legacy:${key(1)}", "legacy"), null) }
        shouldThrow<IllegalStateException> { KeyedKeyWrapper(ring("legacy:${key(1)}", "legacy"), null) }
    }

    private fun account(): UUID {
        val id = UUID.randomUUID()
        jdbc.sql("insert into app_user (id, email, password_hash) values (?, ?, '!')").params(id, "rotation-$id@example.test").update()
        return id
    }

    private fun managedClient(
        owner: UUID,
        cipher: SecretCipher,
        label: String,
        email: String?,
    ): UUID {
        val workspace = UUID.randomUUID()
        val taxpayer = UUID.randomUUID()
        jdbc
            .sql("insert into workspace (id, kind, created_by, created_at) values (?, 'solo', ?, now())")
            .params(workspace, owner)
            .update()
        jdbc.sql("insert into taxpayer (id, kind, workspace_id) values (?, 'managed', ?)").params(taxpayer, workspace).update()
        jdbc
            .sql(
                "insert into managed_client (taxpayer_id, workspace_id, display_name_cipher, email_cipher, created_by) values (?, ?, ?, ?, ?)",
            ).params(taxpayer, workspace, cipher.encrypt(label), email?.let(cipher::encrypt), owner)
            .update()
        return taxpayer
    }

    private fun signingKey(
        kid: String,
        wrapped: String,
    ) {
        jdbc
            .sql(
                "insert into signing_key (kid, algorithm, state, public_jwk, private_key_enc, created_at, activated_at) " +
                    "values (?, 'RS256', 'published', '{}', ?, now(), now())",
            ).params(kid, wrapped)
            .update()
    }

    private fun stored(kid: String): String =
        jdbc
            .sql("select private_key_enc from signing_key where kid = ?")
            .param(kid)
            .query(String::class.java)
            .single()

    private fun totp(
        user: UUID,
        cipher: SecretCipher,
    ): String =
        cipher.decrypt(
            jdbc
                .sql("select secret_cipher from user_totp where user_id = ?")
                .param(user)
                .query(String::class.java)
                .single(),
        )

    private fun label(
        client: UUID,
        cipher: SecretCipher,
    ): String =
        cipher.decrypt(
            jdbc
                .sql(
                    "select display_name_cipher from managed_client where taxpayer_id = ?",
                ).param(client)
                .query(String::class.java)
                .single(),
        )
}

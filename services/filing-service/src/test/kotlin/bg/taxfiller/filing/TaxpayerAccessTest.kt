package bg.taxfiller.filing

import bg.taxfiller.filing.model.TaxCase
import bg.taxfiller.messaging.RevokedGrantCache
import bg.taxfiller.security.Scopes
import bg.taxfiller.security.TestTokens
import bg.taxfiller.security.authz.DecisionRecord
import bg.taxfiller.security.authz.DecisionRecorder
import com.nimbusds.jwt.JWTClaimsSet
import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.shouldBe
import org.flywaydb.core.Flyway
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.boot.test.context.TestConfiguration
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Import
import org.springframework.context.annotation.Primary
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.jdbc.datasource.DriverManagerDataSource
import org.springframework.test.context.DynamicPropertyRegistry
import org.springframework.test.context.DynamicPropertySource
import org.springframework.test.web.servlet.get
import java.sql.DriverManager
import java.time.Duration
import java.time.Instant
import java.util.Date
import java.util.UUID

/** A decision recorder a test can break (the outbox down: every record lost); while working it keeps nothing. */
class SwitchableDecisionRecorder : DecisionRecorder {
    @Volatile var failing = false

    override fun record(record: DecisionRecord) {
        check(!failing) { "outbox down" }
    }
}

@TestConfiguration
class SwitchableDecisionRecorderBeans {
    @Bean
    @Primary
    fun switchableDecisionRecorder(): SwitchableDecisionRecorder = SwitchableDecisionRecorder()
}

/** Tokens and managed cases for the AC01 tests: a managed taxpayer's case is one whose `workspace_id` names its workspace. */
abstract class TaxpayerAccessTestBase : CaseApiTestBase() {
    /** A custodian token (AC05 exchange): `sub` the managed taxpayer, `act.sub` the accountant, `ws` the workspace, no grant. */
    protected fun custodian(
        taxpayer: String,
        accountant: String,
        workspace: String,
    ): String =
        "Bearer " +
            tokens.sign(
                JWTClaimsSet
                    .Builder()
                    .subject(taxpayer)
                    .issuer(tokens.issuer)
                    .audience(tokens.audience)
                    // test-quality: allow-clock token is validated against the real time by the resource server
                    .issueTime(Date.from(Instant.now().minusSeconds(1)))
                    // test-quality: allow-clock token is validated against the real time by the resource server
                    .expirationTime(Date.from(Instant.now().plusSeconds(300)))
                    .claim("roles", emptyList<String>())
                    .claim("act", mapOf("sub" to accountant, "tier" to "accountant"))
                    .claim("ws", workspace)
                    .claim("scope", "case:read case:write documents:read documents:write filing:prepare")
                    .claim("amr", listOf("pwd"))
                    .claim("azp", TestTokens.APP_CLIENT)
                    .build(),
            )

    /** A case of a managed taxpayer held by [workspace]. */
    protected fun managedCase(
        taxpayer: String,
        workspace: String,
    ): TaxCase {
        val case = newCase(taxpayer)
        jdbc.sql("update tax_case set workspace_id = ? where id = ?").params(UUID.fromString(workspace), case.id).update()
        return cases.find(case.id)!!
    }

    protected fun read(
        case: TaxCase,
        auth: String,
    ) = getJson("/v1/cases/${case.id}", auth)

    protected fun listed(auth: String): List<String> = body(getJson("/v1/cases", auth)).map { it["id"].asText() }
}

/**
 * AC01 with flag `accountant.taxpayer_access` on: a case is decided by its taxpayer. The authorization matrix: the
 * taxpayer in person, another person, the custodian of the workspace that holds a managed taxpayer, a custodian of
 * another workspace, the same custodian on another client, the accountant in person, a delegate and a revoked grant.
 */
@SpringBootTest(properties = ["taxfiller.filing.consumer-enabled=false", "taxfiller.filing.flags.enabled=accountant.taxpayer_access"])
@AutoConfigureMockMvc
@Import(FilingTestBeans::class, SwitchableDecisionRecorderBeans::class)
class TaxpayerAccessTest : TaxpayerAccessTestBase() {
    companion object {
        @JvmStatic
        @DynamicPropertySource
        fun database(registry: DynamicPropertyRegistry) {
            registry.add("spring.datasource.url") { FilingTestDatabase.url }
            registry.add("spring.flyway.default-schema") { FilingTestDatabase.schema }
        }
    }

    @Autowired lateinit var revoked: RevokedGrantCache

    @Autowired lateinit var recorder: SwitchableDecisionRecorder

    private val workspace = UUID.randomUUID().toString()
    private val accountant = user()

    @Test
    fun `the taxpayer reads their own case in person, another person gets 404`() {
        val owner = user()
        val case = newCase(owner)
        read(case, bearer(owner)).andExpect { status { isOk() } }
        listed(bearer(owner)) shouldContainExactly listOf(case.id.toString())
        read(case, bearer(user())).andExpect {
            status { isNotFound() }
            jsonPath("$.code") { value("case_not_found") }
        }
    }

    @Test
    fun `the custodian of the holding workspace works on the managed taxpayer's case, one taxpayer per token`() {
        val client = user()
        val case = managedCase(client, workspace)
        val auth = custodian(client, accountant, workspace)
        read(case, auth).andExpect { status { isOk() } }
        listed(auth) shouldContainExactly listOf(case.id.toString())
        putAnswer(case.id, auth, "Q1", "a").andExpect { status { isOk() } }

        // the same accountant's token for this client never reaches another client of the workspace
        val other = managedCase(user(), workspace)
        read(other, auth).andExpect { status { isNotFound() } }
    }

    @Test
    fun `a custodian token of another workspace is refused with workspace_mismatch`() {
        val client = user()
        val case = managedCase(client, workspace)
        read(case, custodian(client, accountant, UUID.randomUUID().toString())).andExpect {
            status { isForbidden() }
            jsonPath("$.code") { value("workspace_mismatch") }
        }
    }

    @Test
    fun `a custodian token on a personal case is 404, and the accountant in person holds no case permission`() {
        val owner = user()
        val personal = newCase(owner)
        read(personal, custodian(owner, accountant, workspace)).andExpect { status { isNotFound() } }

        val case = managedCase(user(), workspace)
        val inPerson = "Bearer ${tokens.member(accountant, workspace, emptyList())}"
        read(case, inPerson).andExpect { status { isForbidden() } }
    }

    @Test
    fun `a delegate keeps working under the grant, and a revoked grant is refused`() {
        val owner = user()
        val case = newCase(owner)
        val grant = "g-" + UUID.randomUUID()
        val auth = "Bearer ${tokens.delegatedUnder(grant, owner, accountant, setOf(Scopes.CASE_READ))}"
        read(case, auth).andExpect { status { isOk() } }
        // test-quality: allow-clock a revoked grant stays revoked until expiry, judged by the real clock
        revoked.record(grant, Instant.now(), Instant.now().plus(Duration.ofDays(30)))
        read(case, auth).andExpect {
            status { isForbidden() }
            jsonPath("$.code") { value("grant_expired") }
        }
    }

    @Test
    fun `a lost decision record refuses the custodian and the delegate with audit_unavailable, not the taxpayer`() {
        val client = user()
        val case = managedCase(client, workspace)
        recorder.failing = true
        try {
            read(case, custodian(client, accountant, workspace)).andExpect {
                status { isServiceUnavailable() }
                jsonPath("$.code") { value("audit_unavailable") }
            }
            read(case, delegated(client, Scopes.CASE_READ)).andExpect {
                status { isServiceUnavailable() }
                jsonPath("$.code") { value("audit_unavailable") }
            }
            read(case, bearer(client)).andExpect { status { isOk() } }
        } finally {
            recorder.failing = false
        }
    }

    @Test
    fun `a grant is held to its countries`() {
        val owner = user()
        val case = newCase(owner)
        read(case, "Bearer ${tokens.delegatedIn(listOf("BG"), owner, accountant)}").andExpect { status { isOk() } }
        read(case, "Bearer ${tokens.delegatedIn(listOf("DE"), owner, accountant)}").andExpect {
            status { isForbidden() }
            jsonPath("$.code") { value("grant_country_mismatch") }
        }
    }

    @Test
    fun `a details row is keyed by the case's taxpayer`() {
        val owner = user()
        val case = newCase(owner)
        putDetails(case.id, bearer(owner), fullDetails()).andExpect { status { isOk() } }
        jdbc
            .sql("select taxpayer_id from taxpayer_details where case_id = ?")
            .param(case.id)
            .query(UUID::class.java)
            .single() shouldBe UUID.fromString(owner)
    }
}

/** AC01 with the flag off (default): nothing changes; a custodian token reaches no case, a grant's countries are not read. */
@SpringBootTest(properties = ["taxfiller.filing.consumer-enabled=false"])
@AutoConfigureMockMvc
@Import(FilingTestBeans::class)
class TaxpayerAccessOffTest : TaxpayerAccessTestBase() {
    companion object {
        @JvmStatic
        @DynamicPropertySource
        fun database(registry: DynamicPropertyRegistry) {
            registry.add("spring.datasource.url") { FilingTestDatabase.url }
            registry.add("spring.flyway.default-schema") { FilingTestDatabase.schema }
        }
    }

    @Test
    fun `the case is decided as before AC01`() {
        val owner = user()
        val workspace = UUID.randomUUID().toString()
        val accountant = user()
        val managed = managedCase(owner, workspace)
        read(managed, bearer(owner)).andExpect { status { isOk() } }
        read(managed, custodian(owner, accountant, workspace)).andExpect { status { isNotFound() } }
        read(managed, "Bearer ${tokens.delegatedIn(listOf("DE"), owner, accountant)}").andExpect { status { isOk() } }
    }
}

/** AC01: V25 keys every existing details row by its case's taxpayer. Real migrations on a schema of its own, from V23. */
class TaxpayerKeysBackfillTest {
    @Test
    fun `existing details rows get their case's taxpayer`() {
        val schema = "test_tp_" + System.nanoTime().toString(36)
        DriverManager.getConnection(BASE, USER, PASSWORD).use { c -> c.createStatement().use { it.execute("create schema \"$schema\"") } }
        try {
            val url = "$BASE?currentSchema=$schema"
            flyway(schema, url, "23").migrate()
            val jdbc = JdbcClient.create(DriverManagerDataSource(url, USER, PASSWORD))
            val taxpayer = UUID.randomUUID()
            val case = UUID.randomUUID()
            jdbc
                .sql("insert into tax_case (id, taxpayer_id, tax_year, currency) values (?, ?, 2026, 'EUR')")
                .params(case, taxpayer)
                .update()
            jdbc.sql("insert into taxpayer_details (case_id, updated_by) values (?, ?)").params(case, taxpayer).update()
            flyway(schema, url, "latest").migrate()
            jdbc
                .sql("select taxpayer_id from taxpayer_details where case_id = ?")
                .param(case)
                .query(UUID::class.java)
                .single() shouldBe taxpayer
        } finally {
            DriverManager.getConnection(BASE, USER, PASSWORD).use { c ->
                c.createStatement().use { it.execute("drop schema if exists \"$schema\" cascade") }
            }
        }
    }

    private fun flyway(
        schema: String,
        url: String,
        target: String,
    ): Flyway =
        Flyway
            .configure()
            .dataSource(url, USER, PASSWORD)
            .schemas(schema)
            .defaultSchema(schema)
            .target(target)
            .load()

    private companion object {
        const val BASE = "jdbc:postgresql://localhost:5432/filing"
        const val USER = "filing_svc"
        const val PASSWORD = "dev-service"
    }
}

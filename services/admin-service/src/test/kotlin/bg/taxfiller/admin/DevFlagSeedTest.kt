package bg.taxfiller.admin

import bg.taxfiller.admin.config.AdminProperties
import bg.taxfiller.admin.config.DevFlagSeedRunner
import bg.taxfiller.admin.service.DevFlagSeeder
import bg.taxfiller.flags.model.FlagDefinition
import bg.taxfiller.flags.model.FlagType
import bg.taxfiller.flags.registry.FlagRegistry
import io.kotest.matchers.collections.shouldBeEmpty
import io.kotest.matchers.collections.shouldContain
import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.collections.shouldNotContain
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.DefaultApplicationArguments
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.context.ApplicationContext
import org.springframework.context.annotation.Import
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.test.context.ActiveProfiles
import org.springframework.test.context.DynamicPropertyRegistry
import org.springframework.test.context.DynamicPropertySource
import java.time.LocalDate

class DevFlagSelectionTest {
    private fun flag(
        key: String,
        client: Boolean,
        type: FlagType = FlagType.BOOLEAN,
    ) = FlagDefinition(key, "d", "o", type, if (type == FlagType.BOOLEAN) false else "a", client, LocalDate.of(2030, 1, 1), listOf("a"))

    private val definitions =
        listOf(
            flag("firm.workspace_frame", client = true),
            flag("portal.journey", client = true),
            flag("cookies.consent_banner", client = true),
            flag("firm.proposals", client = false),
            flag("client.min_version_web", client = false, type = FlagType.VARIANT),
        )

    private fun keys(
        turnOn: List<String>,
        except: Set<String> = emptySet(),
    ) = DevFlagSeeder.select(definitions, turnOn, except).first.map { it.key }

    @Test
    fun `client chooses every boolean client flag, so a new client flag needs no list edit`() {
        keys(listOf("client")) shouldContainExactly listOf("firm.workspace_frame", "portal.journey", "cookies.consent_banner")
    }

    @Test
    fun `except leaves flags alone and keys add flags the client word does not cover`() {
        keys(listOf("client", " firm.proposals "), setOf("cookies.consent_banner")) shouldContainExactly
            listOf("firm.workspace_frame", "portal.journey", "firm.proposals")
    }

    @Test
    fun `a variant flag or an unknown key is never chosen and is reported`() {
        val (chosen, unknown) = DevFlagSeeder.select(definitions, listOf("client.min_version_web", "no.such", ""), emptySet())
        chosen.shouldBeEmpty()
        unknown shouldContainExactly listOf("client.min_version_web", "no.such")
    }
}

/** The dev profile with `turn-on: client`: what `pnpm dev:stack -- --e2e` starts. */
@SpringBootTest(
    properties = [
        "taxfiller.admin.nats.enabled=false",
        "taxfiller.admin.dev-flags.turn-on=client",
        "taxfiller.admin.dev-flags.except=cookies.consent_banner",
    ],
)
@ActiveProfiles("dev")
@Import(TestBeans::class)
class DevFlagSeedRunnerTest {
    companion object {
        @JvmStatic
        @DynamicPropertySource
        fun database(registry: DynamicPropertyRegistry) = databaseProperties(registry)
    }

    @Autowired lateinit var runner: DevFlagSeedRunner

    @Autowired lateinit var seeder: DevFlagSeeder

    @Autowired lateinit var registry: FlagRegistry

    @Autowired lateinit var jdbc: JdbcTemplate

    @BeforeEach
    fun clean() {
        jdbc.update("delete from flag_value")
        jdbc.update("delete from flag_history")
    }

    /** flag key -> the rule's `everyone`, of the environment dev. */
    private fun seeded(): Map<String, Boolean> =
        jdbc
            .queryForList("select flag_key, (rule ->> 'everyone')::boolean as everyone from flag_value where environment = 'dev'")
            .associate { it["flag_key"] as String to it["everyone"] as Boolean }

    private fun run() = runner.run(DefaultApplicationArguments())

    @Test
    fun `a fresh database gets every client flag on for everyone, less the excepted, in the history as the seed`() {
        run()
        val values = seeded()
        val client = registry.definitions.filter { it.client && it.type == FlagType.BOOLEAN }.map { it.key } - "cookies.consent_banner"
        values.keys shouldBe client.toSet()
        values.keys shouldContain "firm.workspace_frame"
        values.keys shouldNotContain "cookies.consent_banner"
        values.values.toSet() shouldBe setOf(true)
        jdbc.queryForList("select distinct changed_by from flag_history", String::class.java) shouldContainExactly listOf("dev-seed")
    }

    @Test
    fun `a flag someone set keeps its value, and a second start changes nothing`() {
        jdbc.update(
            "insert into flag_value (flag_key, environment, rule, updated_by, updated_at) " +
                "values ('firm.workspace_frame', 'dev', '{\"everyone\":false}'::jsonb, 'admin-1', now())",
        )
        run()
        val history = jdbc.queryForObject("select count(*) from flag_history", Long::class.java)
        run()
        seeded()["firm.workspace_frame"] shouldBe false
        jdbc.queryForObject("select count(*) from flag_history", Long::class.java) shouldBe history
    }

    @Test
    fun `the environment prod is refused whatever the profile`() {
        val props = AdminProperties(environment = "prod", devFlags = AdminProperties.DevFlags(turnOn = listOf("client")))
        DevFlagSeedRunner(seeder, props).run(DefaultApplicationArguments())
        jdbc.queryForObject("select count(*) from flag_value", Long::class.java) shouldBe 0L
    }
}

/** Without the dev or local profile (every deployment) the runner does not exist. */
@SpringBootTest(properties = ["taxfiller.admin.nats.enabled=false"])
@Import(TestBeans::class)
class DevFlagSeedProfileTest {
    companion object {
        @JvmStatic
        @DynamicPropertySource
        fun database(registry: DynamicPropertyRegistry) = databaseProperties(registry)
    }

    @Autowired lateinit var context: ApplicationContext

    @Test
    fun `no runner outside the dev and local profiles`() {
        context.getBeanNamesForType(DevFlagSeedRunner::class.java).toList().shouldBeEmpty()
    }
}

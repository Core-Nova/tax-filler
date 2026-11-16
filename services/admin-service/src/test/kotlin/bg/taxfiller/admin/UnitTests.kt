package bg.taxfiller.admin

import bg.taxfiller.admin.event.NatsFlagChangePublisher
import bg.taxfiller.admin.service.FlagRequestGate
import bg.taxfiller.admin.service.RuleValidator
import bg.taxfiller.flags.model.FlagDefinition
import bg.taxfiller.flags.model.FlagRule
import bg.taxfiller.flags.model.FlagType
import bg.taxfiller.messaging.CommandPublisher
import bg.taxfiller.messaging.FlagsChanged
import bg.taxfiller.messaging.FlagsContract
import bg.taxfiller.security.Principal
import bg.taxfiller.security.Role
import bg.taxfiller.testing.assertLayeredArchitecture
import bg.taxfiller.web.ProblemException
import com.fasterxml.jackson.module.kotlin.jacksonObjectMapper
import io.kotest.assertions.throwables.shouldThrow
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import java.time.LocalDate
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicReference

class ArchitectureTest {
    @Test
    fun `layers follow the code guidelines`() {
        assertLayeredArchitecture("bg.taxfiller.admin")
    }
}

class RuleValidatorTest {
    private val boolean = FlagDefinition("a.b", "d", "o", FlagType.BOOLEAN, false, false, LocalDate.of(2030, 1, 1))
    private val variant = FlagDefinition("a.v", "d", "o", FlagType.VARIANT, "x", false, LocalDate.of(2030, 1, 1), listOf("x", "y"))
    private val validator = RuleValidator()

    private fun code(
        definition: FlagDefinition,
        rule: FlagRule,
    ) = shouldThrow<ProblemException> { validator.validate(definition, rule) }.code

    @Test
    fun `a good rule passes`() {
        validator.validate(boolean, FlagRule(percentage = 100, allowList = setOf("u"), roles = setOf("ADMIN")))
        validator.validate(variant, FlagRule(everyone = true, variant = "y"))
        validator.validate(variant, FlagRule(everyone = true))
    }

    @Test
    fun `bad rules are named`() {
        code(boolean, FlagRule(percentage = 101)) shouldBe "percentage_out_of_range"
        code(boolean, FlagRule(allowList = (1..1001).map { "u$it" }.toSet())) shouldBe "allow_list_too_long"
        code(boolean, FlagRule(allowList = setOf("x".repeat(129)))) shouldBe "allow_list_entry_invalid"
        code(boolean, FlagRule(roles = setOf("ROOT"))) shouldBe "unknown_role"
        code(boolean, FlagRule(variant = "x")) shouldBe "variant_not_allowed"
        code(variant, FlagRule(variant = "z")) shouldBe "unknown_variant"
    }
}

class FlagRequestGateTest {
    private val gate = FlagRequestGate(setOf("dev", "prod"), "dev")

    private fun principal(
        roles: Set<Role> = emptySet(),
        scopes: Set<String> = emptySet(),
        actor: String? = null,
    ) = Principal("s", actor, roles, scopes, emptySet(), null, null)

    @Test
    fun `an admin in person passes, a delegated admin does not`() {
        gate.requireAdmin(principal(setOf(Role.ADMIN)))
        shouldThrow<ProblemException> { gate.requireAdmin(principal(setOf(Role.ADMIN), actor = "someone")) }
        shouldThrow<ProblemException> { gate.requireAdmin(principal(setOf(Role.SUPPORT))) }
    }

    @Test
    fun `the snapshot needs the scope`() {
        gate.requireSnapshotReader(principal(scopes = setOf("flags:read")))
        shouldThrow<ProblemException> { gate.requireSnapshotReader(principal(setOf(Role.ADMIN))) }
    }

    @Test
    fun `the environment defaults and unknown names are refused`() {
        gate.environment(null) shouldBe "dev"
        gate.environment(" ") shouldBe "dev"
        gate.environment("prod") shouldBe "prod"
        shouldThrow<ProblemException> { gate.environment("moon") }.code shouldBe "unknown_environment"
    }
}

class NatsFlagChangePublisherTest {
    private class RecordingBus(
        private val failing: Boolean = false,
    ) : CommandPublisher {
        val seen = CountDownLatch(1)
        val subject = AtomicReference<String>()
        val id = AtomicReference<String>()
        val body = AtomicReference<String>()

        override fun publish(
            subject: String,
            messageId: String,
            data: ByteArray,
        ) {
            this.subject.set(subject)
            id.set(messageId)
            body.set(data.toString(Charsets.UTF_8))
            seen.countDown()
            if (failing) error("nats is down")
        }
    }

    private fun publishOne(bus: RecordingBus) {
        NatsFlagChangePublisher(bus, jacksonObjectMapper(), Executors.newSingleThreadExecutor()).use {
            it.publish(FlagsChanged("a.b", "dev", 12))
            bus.seen.await(5, TimeUnit.SECONDS) shouldBe true
        }
    }

    @Test
    fun `publishes the change with a message id and no flag value`() {
        val bus = RecordingBus()
        publishOne(bus)
        bus.subject.get() shouldBe FlagsContract.CHANGED
        bus.id.get() shouldBe "flags-dev-12"
        bus.body.get() shouldBe """{"flagKey":"a.b","environment":"dev","revision":12}"""
    }

    @Test
    fun `a publish failure is swallowed so the change still succeeds`() {
        publishOne(RecordingBus(failing = true))
    }
}

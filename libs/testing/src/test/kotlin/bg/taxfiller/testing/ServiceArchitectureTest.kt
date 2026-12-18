package bg.taxfiller.testing

import com.tngtech.archunit.core.importer.ClassFileImporter
import io.kotest.assertions.throwables.shouldThrow
import io.kotest.matchers.string.shouldContain
import org.junit.jupiter.api.Test

class ServiceArchitectureTest {
    private fun check(
        type: ServiceType,
        sample: String,
    ) {
        val base = "$SAMPLES.$sample"
        val classes = ClassFileImporter().importPackages(base)
        architectureRulesFor(type, base).forEach { it.check(classes) }
    }

    @Test
    fun `a repository calling a service fails and the loop is reported as a cycle`() {
        val error = shouldThrow<AssertionError> { check(ServiceType.REST_SERVICE, "bad") }

        error.message shouldContain "LoopRepository"
    }

    @Test
    fun `the cycle rule names the cycle`() {
        val base = "$SAMPLES.bad"
        val classes = ClassFileImporter().importPackages(base)
        val cycleRule = architectureRulesFor(ServiceType.REST_SERVICE, base).last()

        val error = shouldThrow<AssertionError> { cycleRule.check(classes) }

        error.message shouldContain "Cycle"
    }

    @Test
    fun `a rules module reaching into a layer fails only for a rules engine`() {
        val base = "$SAMPLES.bad"
        val classes = ClassFileImporter().importPackages(base)
        val rulesRule = architectureRulesFor(ServiceType.RULES_ENGINE, base).last()

        val error = shouldThrow<AssertionError> { rulesRule.check(classes) }

        error.message shouldContain "LeakyRule"
    }

    @Test
    fun `a clean service passes, config wiring included`() {
        check(ServiceType.REST_SERVICE, "good")
        check(ServiceType.RULES_ENGINE, "good")
    }

    private companion object {
        const val SAMPLES = "bg.taxfiller.testing.archsample"
    }
}

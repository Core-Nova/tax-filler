package bg.taxfiller.compliance

import bg.taxfiller.compliance.dto.AmlHold
import bg.taxfiller.compliance.dto.AmlRetention
import bg.taxfiller.compliance.model.AmlFileKind
import bg.taxfiller.compliance.model.HoldReasons
import bg.taxfiller.compliance.model.RecordKinds
import bg.taxfiller.compliance.model.RetentionReasons
import bg.taxfiller.compliance.service.AmlFileRules
import bg.taxfiller.security.authz.Requires
import bg.taxfiller.security.authz.ResourceTypes
import io.kotest.assertions.withClue
import io.kotest.matchers.collections.shouldBeEmpty
import io.kotest.matchers.collections.shouldNotBeEmpty
import io.kotest.matchers.string.shouldContain
import io.kotest.matchers.string.shouldStartWith
import org.junit.jupiter.api.Test
import org.springframework.context.annotation.ClassPathScanningCandidateComponentProvider
import org.springframework.core.type.filter.AnnotationTypeFilter
import org.springframework.web.bind.annotation.RestController

/**
 * V22, no tipping-off (ЗМИП чл. 80 `[verify]`): audit-service keeps every record of this service, of an `aml.*`
 * permission and of the types `aml_file` and `training_entry` out of a taxpayer's "who saw my data" (its `TaxpayerView`).
 * These guards fail when this service starts to write records that rule would not catch: a record kind guarded by
 * another permission, an endpoint that needs a non-AML permission on a record, or a new service name.
 */
class NoTippingOffGuardTest {
    @Test
    fun `every record kind is written under an AML permission`() {
        RecordKinds.ALL.all.shouldNotBeEmpty()
        for (kind in RecordKinds.ALL.all) {
            withClue("${kind.type}: decide its client visibility (V22) before guarding it with another permission") {
                kind.writePermission shouldStartWith "aml."
            }
        }
    }

    @Test
    fun `every endpoint on a record needs AML permissions only, firm-wide reads aside`() {
        val scanner = ClassPathScanningCandidateComponentProvider(false)
        scanner.addIncludeFilter(AnnotationTypeFilter(RestController::class.java))
        val controllers = scanner.findCandidateComponents("bg.taxfiller.compliance.controller").map { Class.forName(it.beanClassName) }
        controllers.shouldNotBeEmpty()
        val outside =
            controllers
                .flatMap { it.declaredMethods.toList() }
                .mapNotNull { method -> method.getAnnotation(Requires::class.java)?.let { method to it } }
                .filterNot { (_, requires) -> requires.value.all { it.startsWith("aml.") } }
                .filterNot { (_, requires) -> requires.resource == ResourceTypes.ACTIVE_FIRM && requires.value.all { it == "firm.read" } }
                .map { (method, requires) -> "${method.declaringClass.simpleName}.${method.name} ${requires.value.toList()}" }
        outside.shouldBeEmpty()
    }

    @Test
    fun `the codes for keeping a file longer or holding it say nothing of the authorities`() {
        val codes =
            RetentionReasons.ALL + HoldReasons.ALL + listOf(AmlFileKind.HOLD, AmlFileKind.RETENTION, AmlFileRules.ON_HOLD) +
                AmlRetention::class.java.declaredFields.map { it.name } + AmlHold::class.java.declaredFields.map { it.name }
        val telling =
            Regex("disclos|report|authorit|directorate|instruct|order|suspic|investigat|agency|police|state", RegexOption.IGNORE_CASE)
        codes.filter { telling.containsMatchIn(it) }.shouldBeEmpty()
    }

    @Test
    fun `the service writes its records under the name audit-service hides`() {
        val config = javaClass.getResource("/application.yml")!!.readText()
        config shouldContain "name: compliance-service"
    }
}

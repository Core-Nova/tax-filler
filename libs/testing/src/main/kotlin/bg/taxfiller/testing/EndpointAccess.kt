package bg.taxfiller.testing

import com.tngtech.archunit.core.domain.JavaMethod
import com.tngtech.archunit.core.importer.ClassFileImporter
import com.tngtech.archunit.core.importer.ImportOption
import com.tngtech.archunit.lang.ArchCondition
import com.tngtech.archunit.lang.ArchRule
import com.tngtech.archunit.lang.ConditionEvents
import com.tngtech.archunit.lang.SimpleConditionEvent
import com.tngtech.archunit.lang.syntax.ArchRuleDefinition.methods

private const val WEB = "org.springframework.web.bind.annotation."
private val MAPPINGS = listOf("GetMapping", "PostMapping", "PutMapping", "DeleteMapping", "PatchMapping", "RequestMapping").map { WEB + it }
private val ACCESS = listOf("bg.taxfiller.security.authz.Requires", "bg.taxfiller.security.authz.NoPermission")

/** True when the method answers HTTP: a request mapping on a method of a `@RestController`. */
private fun isEndpoint(method: JavaMethod): Boolean =
    method.owner.isAnnotatedWith(WEB + "RestController") && MAPPINGS.any { method.isAnnotatedWith(it) }

private val declaresAccess =
    object : ArchCondition<JavaMethod>("declare @Requires or @NoPermission") {
        override fun check(
            method: JavaMethod,
            events: ConditionEvents,
        ) {
            if (!isEndpoint(method) || ACCESS.any { method.isAnnotatedWith(it) }) return
            events.add(SimpleConditionEvent.violated(method, "${method.fullName} declares neither @Requires nor @NoPermission"))
        }
    }

/**
 * PV06: every endpoint says what it needs, a permission of the catalogue (`@Requires`) or why it needs none
 * (`@NoPermission`). Annotations are matched by name, so this library needs neither Spring nor libs/security.
 */
fun endpointAccessRule(): ArchRule = methods().should(declaresAccess).allowEmptyShould(true)

/** Fails when a controller method in [basePackage] declares neither `@Requires` nor `@NoPermission`. */
fun assertEveryEndpointDeclaresAccess(basePackage: String) {
    val classes =
        ClassFileImporter()
            .withImportOption(ImportOption.DoNotIncludeTests())
            .importPackages(basePackage)
    endpointAccessRule().check(classes)
}

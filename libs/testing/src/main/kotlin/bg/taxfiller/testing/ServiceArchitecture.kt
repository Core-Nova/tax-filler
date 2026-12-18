package bg.taxfiller.testing

import com.tngtech.archunit.base.DescribedPredicate
import com.tngtech.archunit.core.domain.JavaClass
import com.tngtech.archunit.core.domain.JavaClasses
import com.tngtech.archunit.core.importer.ClassFileImporter
import com.tngtech.archunit.core.importer.ImportOption
import com.tngtech.archunit.lang.ArchRule
import com.tngtech.archunit.lang.syntax.ArchRuleDefinition.noClasses
import com.tngtech.archunit.library.dependencies.SlicesRuleDefinition.slices

/**
 * The type of a Kotlin service, as written in docs/engineering/service-types.yaml (CE02). The type picks
 * the layer checks (CE03); `scripts/layer-checks.test.mjs` fails when a service's architecture test asks
 * for another type than the file gives it.
 */
enum class ServiceType(
    val label: String,
) {
    /** Controller -> service -> repository over its own database. */
    REST_SERVICE("REST service"),

    /** A REST service plus a `rules` domain module (rule packs, interview engine) that knows no layer. */
    RULES_ENGINE("rules engine"),
}

/** The layer packages a rules module may not use; `model` (plain domain types) is shared with it. */
private val LAYER_PACKAGES = listOf("controller", "service", "repository", "entity", "dto", "mapper", "client", "event", "config")

/**
 * The direction checks for [type] (CE03), on top of the frozen layer rules of [layeredArchitectureRules]:
 * a repository never imports a service or a controller, a service never imports a controller, and the
 * packages directly under [basePackage] have no cycles. As in the layer rules, `config` (wiring) and
 * `event` (consumers and schedulers that call a service) may use every package, so edges that start
 * there are not part of the cycle check; a service publishing through `event` is still checked.
 */
fun architectureRulesFor(
    type: ServiceType,
    basePackage: String,
): List<ArchRule> =
    when (type) {
        ServiceType.REST_SERVICE -> directionRules(basePackage)
        ServiceType.RULES_ENGINE -> directionRules(basePackage) + rulesModuleRule(basePackage)
    }

/**
 * The architecture test of a Kotlin service: the layer rules (frozen baseline in
 * `src/test/resources/archunit_store`) and the direction rules of its type, which have no baseline.
 */
fun assertArchitecture(
    type: ServiceType,
    basePackage: String,
) {
    assertLayeredArchitecture(basePackage)
    val classes = importMain(basePackage)
    architectureRulesFor(type, basePackage).forEach { rule -> rule.check(classes) }
}

private fun importMain(basePackage: String): JavaClasses =
    ClassFileImporter()
        .withImportOption(ImportOption.DoNotIncludeTests())
        .importPackages(basePackage)

private fun directionRules(basePackage: String): List<ArchRule> =
    listOf(
        noClasses()
            .that()
            .resideInAPackage("$basePackage.repository..")
            .should()
            .dependOnClassesThat()
            .resideInAnyPackage("$basePackage.service..", "$basePackage.controller..")
            .allowEmptyShould(true)
            .because("a repository reads and writes its own tables and never calls upwards (CE03)"),
        noClasses()
            .that()
            .resideInAPackage("$basePackage.service..")
            .should()
            .dependOnClassesThat()
            .resideInAPackage("$basePackage.controller..")
            .allowEmptyShould(true)
            .because("a service knows nothing about HTTP (CE03)"),
        slices()
            .matching("$basePackage.(*)..")
            .should()
            .beFreeOfCycles()
            .ignoreDependency(
                DescribedPredicate.describe<JavaClass>("config (wiring) or event (consumers calling services)") {
                    it.packageName.startsWith("$basePackage.config") || it.packageName.startsWith("$basePackage.event")
                },
                DescribedPredicate.alwaysTrue(),
            ).allowEmptyShould(true)
            .because("packages of a service depend on each other in one direction only (CE03)"),
    )

private fun rulesModuleRule(basePackage: String): ArchRule =
    noClasses()
        .that()
        .resideInAPackage("$basePackage.rules..")
        .should()
        .dependOnClassesThat()
        .resideInAPackage("$basePackage.[${LAYER_PACKAGES.joinToString("|")}]..")
        .allowEmptyShould(true)
        .because("the rules module is used by services and knows nothing of HTTP, storage or wiring (W10, CE03)")

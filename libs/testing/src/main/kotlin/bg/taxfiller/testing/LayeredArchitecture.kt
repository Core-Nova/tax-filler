package bg.taxfiller.testing

import com.tngtech.archunit.base.DescribedPredicate
import com.tngtech.archunit.core.importer.ClassFileImporter
import com.tngtech.archunit.core.importer.ImportOption
import com.tngtech.archunit.lang.ArchRule
import com.tngtech.archunit.lang.syntax.ArchRuleDefinition.noClasses
import com.tngtech.archunit.library.Architectures.layeredArchitecture
import com.tngtech.archunit.library.freeze.FreezingArchRule

private const val CONTROLLER = "..controller.."
private const val SERVICE = "..service.."
private const val REPOSITORY = "..repository.."
private const val ENTITY = "..entity.."
private const val DTO = "..dto.."

/** Where each module keeps the frozen (known) violations; the file may only shrink. */
private const val STORE_PATH = "src/test/resources/archunit_store"

/** Set `-PfreezeArchitecture` on the Gradle command line to (re)create the store from today's violations. */
private const val CREATE_STORE_PROPERTY = "archunit.freeze.create"

/**
 * The rules of code guideline 1: controller -> service -> repository, controllers never touch
 * repositories or entities, entities never reach controllers or DTOs, services never see controllers.
 * Layers are optional so a module that has not adopted the package layout yet passes trivially.
 * config (wiring) and event (consumers and publishers that call a service) packages may use any layer.
 */
fun layeredArchitectureRules(): List<ArchRule> =
    listOf(
        layeredArchitecture()
            .consideringAllDependencies()
            .layer("controller")
            .definedBy(CONTROLLER)
            .layer("service")
            .definedBy(SERVICE)
            .layer("repository")
            .definedBy(REPOSITORY)
            .withOptionalLayers(true)
            .ignoreDependency(
                DescribedPredicate.describe("config or event") {
                    it.packageName.contains(".config") ||
                        it.packageName.contains(".event")
                },
                DescribedPredicate.alwaysTrue(),
            ).whereLayer("controller")
            .mayNotBeAccessedByAnyLayer()
            .whereLayer("service")
            .mayOnlyBeAccessedByLayers("controller")
            .whereLayer("repository")
            .mayOnlyBeAccessedByLayers("service")
            .because("controller -> service -> repository, never upwards or skipping a layer"),
        noClasses()
            .that()
            .resideInAPackage(CONTROLLER)
            .should()
            .dependOnClassesThat()
            .resideInAnyPackage(REPOSITORY, ENTITY)
            .because("controllers talk to services and DTOs only"),
        noClasses()
            .that()
            .resideInAnyPackage(ENTITY, DTO)
            .should()
            .dependOnClassesThat()
            .resideInAnyPackage(CONTROLLER, SERVICE, REPOSITORY)
            .because("entities and DTOs carry data, they do not call upwards"),
        noClasses()
            .that()
            .resideInAPackage(DTO)
            .should()
            .dependOnClassesThat()
            .resideInAPackage(ENTITY)
            .because("an entity never leaks into a response or request shape"),
        noClasses()
            .that()
            .resideInAPackage(SERVICE)
            .should()
            .dependOnClassesThat()
            .resideInAPackage(CONTROLLER)
            .because("services know nothing about HTTP"),
    )

/**
 * Checks [basePackage] against the layer rules in freeze mode: violations already recorded in
 * `src/test/resources/archunit_store` are tolerated, any new violation fails the test.
 */
fun assertLayeredArchitecture(basePackage: String) {
    configureFreezeStore()
    val classes =
        ClassFileImporter()
            .withImportOption(ImportOption.DoNotIncludeTests())
            .importPackages(basePackage)
    layeredArchitectureRules().forEach { rule -> FreezingArchRule.freeze(rule.allowEmptyShould(true)).check(classes) }
}

private fun configureFreezeStore() {
    val config =
        com.tngtech.archunit.ArchConfiguration
            .get()
    config.setProperty("freeze.store.default.path", STORE_PATH)
    config.setProperty("freeze.store.default.allowStoreCreation", System.getProperty(CREATE_STORE_PROPERTY, "false"))
    config.setProperty("freeze.refreeze", "false")
}

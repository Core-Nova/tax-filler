package bg.taxfiller.engine

import bg.taxfiller.testing.assertDependsOnlyOnJurisdictionApi
import bg.taxfiller.testing.assertEveryEndpointDeclaresAccess
import bg.taxfiller.testing.assertLayeredArchitecture
import com.tngtech.archunit.core.domain.JavaClasses
import com.tngtech.archunit.core.importer.ClassFileImporter
import com.tngtech.archunit.core.importer.ImportOption
import com.tngtech.archunit.lang.syntax.ArchRuleDefinition.classes
import com.tngtech.archunit.lang.syntax.ArchRuleDefinition.noClasses
import org.junit.jupiter.api.Test

class ArchitectureTest {
    @Test
    fun `layers follow the code guidelines`() {
        assertLayeredArchitecture(BASE)
    }

    @Test
    fun `every endpoint declares its permission or why it needs none`() {
        assertEveryEndpointDeclaresAccess(BASE)
    }

    @Test
    fun `the engine reaches countries only through the jurisdiction interfaces`() {
        assertDependsOnlyOnJurisdictionApi(BASE)
    }

    /** W10: every class lives in a layer package or the rules module; the root holds the application class only. */
    @Test
    fun `only the application class sits in the root package`() {
        classes()
            .that()
            .resideInAPackage(BASE)
            .should()
            .haveSimpleNameStartingWith("EngineApplication")
            .because("code belongs to a layer package or to the rules module (W10)")
            .check(main)
    }

    /** W10: rule-pack loading and the interview engine are a domain module the services use, never the other way round. */
    @Test
    fun `the rules module depends on no layer`() {
        noClasses()
            .that()
            .resideInAPackage("$BASE.rules..")
            .should()
            .dependOnClassesThat()
            .resideInAnyPackage(*LAYERS.map { "$BASE.$it.." }.toTypedArray())
            .because("the rules module is used by services and knows nothing of HTTP, storage or wiring (W10)")
            .check(main)
    }

    private companion object {
        const val BASE = "bg.taxfiller.engine"
        val LAYERS = listOf("controller", "service", "repository", "entity", "dto", "mapper", "client", "event", "config")
        val main: JavaClasses by lazy {
            ClassFileImporter().withImportOption(ImportOption.DoNotIncludeTests()).importPackages(BASE)
        }
    }
}

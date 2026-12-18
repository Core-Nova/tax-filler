package bg.taxfiller.filing

import bg.taxfiller.testing.ServiceType
import bg.taxfiller.testing.assertArchitecture
import bg.taxfiller.testing.assertDependsOnlyOnJurisdictionApi
import com.tngtech.archunit.core.domain.JavaClasses
import com.tngtech.archunit.core.importer.ClassFileImporter
import com.tngtech.archunit.core.importer.ImportOption
import com.tngtech.archunit.lang.syntax.ArchRuleDefinition.classes
import com.tngtech.archunit.lang.syntax.ArchRuleDefinition.noClasses
import org.junit.jupiter.api.Test

class ArchitectureTest {
    @Test
    fun `layers follow the code guidelines`() {
        assertArchitecture(ServiceType.REST_SERVICE, "bg.taxfiller.filing")
    }

    @Test
    fun `country rules come through the jurisdiction API only, never from an adapter (CY11)`() {
        assertDependsOnlyOnJurisdictionApi("bg.taxfiller.filing")
    }

    // W08: the module's own, stricter rules; no frozen violations

    @Test
    fun `the root package holds only the application class, every other class sits in its layer`() {
        classes()
            .that()
            .resideInAPackage(BASE)
            .should()
            .haveSimpleNameStartingWith("FilingApplication")
            .because("code guideline 1: controller, service, repository, entity, dto, model, mapper, client, event, config")
            .check(production)
    }

    @Test
    fun `a repository never reaches up to a service, a controller or a request shape`() {
        noClasses()
            .that()
            .resideInAPackage("$BASE.repository..")
            .should()
            .dependOnClassesThat()
            .resideInAnyPackage("$BASE.service..", "$BASE.controller..", "$BASE.dto..")
            .check(production)
    }

    @Test
    fun `a service never sees a controller`() {
        noClasses()
            .that()
            .resideInAPackage("$BASE.service..")
            .should()
            .dependOnClassesThat()
            .resideInAPackage("$BASE.controller..")
            .check(production)
    }

    @Test
    fun `a controller calls services only, never a client of another service`() {
        noClasses()
            .that()
            .resideInAPackage("$BASE.controller..")
            .should()
            .dependOnClassesThat()
            .resideInAnyPackage("$BASE.client..", "$BASE.repository..", "$BASE.entity..")
            .check(production)
    }

    @Test
    fun `mappers and models stay free of services, repositories and clients`() {
        noClasses()
            .that()
            .resideInAnyPackage("$BASE.mapper..", "$BASE.model..")
            .should()
            .dependOnClassesThat()
            .resideInAnyPackage("$BASE.service..", "$BASE.repository..", "$BASE.client..", "$BASE.controller..")
            .check(production)
    }

    private companion object {
        const val BASE = "bg.taxfiller.filing"

        val production: JavaClasses =
            ClassFileImporter()
                .withImportOption(ImportOption.DoNotIncludeTests())
                .importPackages(BASE)
    }
}

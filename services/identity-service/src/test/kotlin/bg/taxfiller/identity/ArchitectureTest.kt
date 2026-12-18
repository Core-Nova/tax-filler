package bg.taxfiller.identity

import bg.taxfiller.testing.ServiceType
import bg.taxfiller.testing.assertArchitecture
import com.tngtech.archunit.core.domain.JavaClasses
import com.tngtech.archunit.core.importer.ClassFileImporter
import com.tngtech.archunit.core.importer.ImportOption
import com.tngtech.archunit.lang.syntax.ArchRuleDefinition.classes
import com.tngtech.archunit.lang.syntax.ArchRuleDefinition.noClasses
import org.junit.jupiter.api.Test
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.stereotype.Repository
import org.springframework.stereotype.Service
import org.springframework.web.bind.annotation.RestController

class ArchitectureTest {
    private val main: JavaClasses =
        ClassFileImporter()
            .withImportOption(ImportOption.DoNotIncludeTests())
            .importPackages(BASE)

    @Test
    fun `layers follow the code guidelines`() {
        assertArchitecture(ServiceType.REST_SERVICE, BASE)
    }

    /** W09: every class sits in a layer package; the root holds only the application class and its `main`. */
    @Test
    fun `nothing but the application class lives in the package root`() {
        classes()
            .that()
            .resideInAPackage(BASE)
            .should()
            .haveSimpleNameStartingWith("IdentityApplication")
            .because("classes belong to controller, service, repository, entity, dto, model, mapper, client, event or config")
            .check(main)
    }

    @Test
    fun `stereotypes sit in their layer`() {
        classes()
            .that()
            .areAnnotatedWith(RestController::class.java)
            .should()
            .resideInAPackage("$BASE.controller")
            .check(main)
        classes()
            .that()
            .areAnnotatedWith(Service::class.java)
            .should()
            .resideInAPackage("$BASE.service")
            .check(main)
        classes()
            .that()
            .areAnnotatedWith(Repository::class.java)
            .should()
            .resideInAPackage("$BASE.repository")
            .check(main)
    }

    /** SQL lives in repositories; config may only hand the JDBC client to a repository it builds. */
    @Test
    fun `only repositories and their wiring touch JDBC`() {
        noClasses()
            .that()
            .resideOutsideOfPackages("$BASE.repository", "$BASE.config")
            .should()
            .dependOnClassesThat()
            .areAssignableTo(JdbcClient::class.java)
            .orShould()
            .dependOnClassesThat()
            .areAssignableTo(JdbcTemplate::class.java)
            .check(main)
    }

    private companion object {
        const val BASE = "bg.taxfiller.identity"
    }
}

package bg.taxfiller.testing

import com.tngtech.archunit.core.importer.ClassFileImporter
import com.tngtech.archunit.core.importer.ImportOption
import com.tngtech.archunit.lang.ArchRule
import com.tngtech.archunit.lang.syntax.ArchRuleDefinition.noClasses

/** The package of the country-neutral interfaces and the registry (libs/jurisdiction); services may use it freely. */
const val JURISDICTION_API_PACKAGE = "bg.taxfiller.jurisdiction"

/** The packages of the country adapters (`jurisdictions/<cc>`, package `bg.taxfiller.jurisdictions.<cc>`), in ArchUnit syntax. */
const val JURISDICTION_ADAPTER_PACKAGES = "bg.taxfiller.jurisdictions.."

/**
 * CY03: code outside the adapters never names an adapter class; it reaches a country only through the interfaces of
 * [JURISDICTION_API_PACKAGE] and the `JurisdictionRegistry`, which finds adapters with `ServiceLoader` at run time. An
 * adapter module may then sit on a service's runtime class path (`runtimeOnly`) without the service depending on it.
 * Package names are matched as text, so this library needs no dependency on libs/jurisdiction.
 */
fun jurisdictionApiOnlyRule(): ArchRule =
    noClasses()
        .that()
        .resideOutsideOfPackage(JURISDICTION_ADAPTER_PACKAGES)
        .should()
        .dependOnClassesThat()
        .resideInAPackage(JURISDICTION_ADAPTER_PACKAGES)
        .because("services depend on the jurisdiction interfaces only; adapters are found through the JurisdictionRegistry")
        .allowEmptyShould(true)

/** Fails when a production class in [basePackage] depends on a class of a country adapter package. Not frozen: no exceptions. */
fun assertDependsOnlyOnJurisdictionApi(basePackage: String) {
    val classes =
        ClassFileImporter()
            .withImportOption(ImportOption.DoNotIncludeTests())
            .importPackages(basePackage)
    jurisdictionApiOnlyRule().check(classes)
}

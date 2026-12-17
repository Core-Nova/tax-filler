plugins {
    id("taxfiller.spring-service")
    id("info.solidsoft.pitest") version "1.15.0"
}

dependencies {
    implementation("com.fasterxml.jackson.dataformat:jackson-dataformat-yaml")
    // CY03: the country-neutral adapter interfaces and JurisdictionRegistry. Adapters join as runtimeOnly only
    // (verifyModuleBoundaries refuses any other configuration; ArchitectureTest refuses any use of an adapter package).
    implementation(project(":libs:jurisdiction"))
    // CY04: the Bulgarian adapter, found with ServiceLoader (taxfiller.engine.countries / ENGINE_COUNTRIES).
    runtimeOnly(project(":jurisdictions:bg"))
}

// Mutation testing of the engine core (H27). Slow, so it is NOT part of `check`:
//   .\gradlew.bat :services:tax-engine:pitest      (report in build/reports/pitest/index.html)
// The rule code moved to jurisdictions/bg in CY04 and is mutation-tested there (:jurisdictions:bg:pitest); here the
// condition evaluator of the interview remains. Threshold to be measured again on this smaller target.
pitest {
    pitestVersion.set("1.17.0")
    junit5PluginVersion.set("1.2.1")
    targetClasses.set(listOf("bg.taxfiller.engine.Conditions*"))
    excludedClasses.set(listOf("bg.taxfiller.engine.config.*", "bg.taxfiller.engine.controller.*", "*Test*"))
    targetTests.set(listOf("bg.taxfiller.engine.InterviewTest", "bg.taxfiller.engine.PackVersionsTest"))
    threads.set(4)
    outputFormats.set(listOf("HTML", "XML"))
    timestampedReports.set(false)
}

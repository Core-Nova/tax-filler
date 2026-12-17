plugins {
    id("taxfiller.kotlin-library")
    // CY11: the synthetic Bulgarian test identities (testing.Synthetic) for this module's and the services' tests
    `java-test-fixtures`
    id("info.solidsoft.pitest") version "1.15.0"
}

// The Bulgarian jurisdiction adapter (CY04): rules of Bulgarian law that cannot be data, behind the interfaces of
// libs/jurisdiction. Plain Kotlin, no framework. Services add it as runtimeOnly only (verifyModuleBoundaries).
dependencies {
    api(project(":libs:jurisdiction"))
    // the country-neutral IBAN checksum; the Bulgarian identifiers (Egn, Lnch, Eik) live here since CY11
    implementation(project(":libs:validation"))
    testFixturesImplementation(project(":libs:validation"))
    // form 2001 as PDF (CY15); PDFBox's commons-logging comes from the services' Spring, so the tests add it
    implementation(project(":libs:pdf"))
    testRuntimeOnly(libs.commons.logging)
    implementation(libs.jackson.kotlin)
    implementation(libs.jackson.jsr310)
    implementation(libs.snakeyaml)
}

// The tests read the real BG packs. They live in tax-engine's resources until the pack registry (CY07) publishes them as
// bundles; they are copied in as test resources only, so this module never depends on the service.
tasks.processTestResources {
    // CY08: only flat bundles, never the overlay/ a later year is authored in
    from(rootProject.file("services/tax-engine/src/main/resources")) {
        include("rulepacks/BG/**")
        exclude("rulepacks/*/*/overlay/**")
    }
}

// The printed form's visual baseline (CY15, moved from submission-service). Regenerate it after an intended layout change:
//   .\gradlew.bat :jurisdictions:bg:test --tests "*VisualBaselineTest*" -Dbaseline.update=true
tasks.withType<Test>().configureEach {
    System.getProperty("baseline.update")?.let { systemProperty("baseline.update", it) }
    systemProperty("java.awt.headless", "true")
    // the baseline files are test inputs: keep the task from being skipped as up to date when one is regenerated
    inputs.dir("src/test/resources/print/baseline")
}

// Mutation testing of the rule code (H27, moved from tax-engine in CY04). Slow, so it is NOT part of `check`:
//   .\gradlew.bat :jurisdictions:bg:pitest      (report in build/reports/pitest/index.html)
pitest {
    pitestVersion.set("1.17.0")
    junit5PluginVersion.set("1.2.1")
    targetClasses.set(listOf("bg.taxfiller.jurisdictions.bg.*"))
    excludedClasses.set(listOf("*Test*"))
    targetTests.set(listOf("bg.taxfiller.jurisdictions.bg.*"))
    threads.set(4)
    outputFormats.set(listOf("HTML", "XML"))
    timestampedReports.set(false)
    mutationThreshold.set(70) // measured 73% on the same code in tax-engine on 2026-11-17, rounded down to 5
}

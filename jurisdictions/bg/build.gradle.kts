plugins {
    id("taxfiller.kotlin-library")
    id("info.solidsoft.pitest") version "1.15.0"
}

// The Bulgarian jurisdiction adapter (CY04): rules of Bulgarian law that cannot be data, behind the interfaces of
// libs/jurisdiction. Plain Kotlin, no framework. Services add it as runtimeOnly only (verifyModuleBoundaries).
dependencies {
    api(project(":libs:jurisdiction"))
    implementation(project(":libs:validation"))
    implementation(libs.jackson.kotlin)
    implementation(libs.jackson.jsr310)
    implementation(libs.snakeyaml)
}

// The tests read the real BG packs. They live in tax-engine's resources until the pack registry (CY07) publishes them as
// bundles; they are copied in as test resources only, so this module never depends on the service.
tasks.processTestResources {
    from(rootProject.file("services/tax-engine/src/main/resources")) { include("rulepacks/BG/**") }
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

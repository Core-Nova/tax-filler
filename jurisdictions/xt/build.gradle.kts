plugins {
    id("taxfiller.kotlin-library")
}

// XT, a fictional country for tests only (CY21): a minimal adapter and its pack (src/main/resources/rulepacks/XT/2026),
// proving that a country is added with a pack and an adapter and no change to any service. XT is an ISO 3166-1
// user-assigned code and XTS the ISO 4217 code reserved for testing. Services may add this module only to a test
// configuration (`testRuntimeOnly`): buildSrc's verifyModuleBoundaries refuses it anywhere else, and
// verifyNoTestOnlyModules fails a service whose runtime class path contains it.
dependencies {
    api(project(":libs:jurisdiction"))
    // the printed return (CY15 FormPrinter); PDFBox's commons-logging comes from the services' Spring, the tests add it
    implementation(project(":libs:pdf"))
    implementation(libs.snakeyaml)
    testRuntimeOnly(libs.commons.logging)
    testImplementation(libs.pdfbox) {
        exclude(group = "commons-logging")
    }
}

tasks.withType<Test>().configureEach {
    systemProperty("java.awt.headless", "true")
}

plugins {
    id("taxfiller.spring-service")
}

dependencies {
    // TP05: producer tests validate the events the service builds against contracts/asyncapi/events.yaml
    testImplementation(libs.json.schema.validator)
    implementation(project(":libs:messaging"))
    // OP01c: the flag client libs/web's error reporter asks for `ops.error_reporting`
    implementation(project(":libs:flags"))
    // F02: typed clients of the hops in contracts/service-calls.yaml (filing-service's case reads), generated from the contracts
    implementation(project(":libs:contract-clients"))
    testImplementation(testFixtures(project(":libs:messaging")))
    // CY15: the return is printed by the country adapter's form printer, found through the registry (never compiled against)
    implementation(project(":libs:jurisdiction"))
    runtimeOnly(project(":jurisdictions:bg"))
    // CY21: XT, the fictional test country (adapter and pack in its jar), for tests only (XtCountryPrintTest)
    testRuntimeOnly(project(":jurisdictions:xt"))
    implementation(libs.snakeyaml)
    implementation("org.springframework.boot:spring-boot-starter-jdbc")
    implementation("org.flywaydb:flyway-core")
    implementation("org.flywaydb:flyway-database-postgresql")
    // the tests read the served PDF back; spring-jcl (Spring Boot) provides commons-logging
    testImplementation(libs.pdfbox) {
        exclude(group = "commons-logging")
    }
    runtimeOnly("org.postgresql:postgresql")
}

// The texts of the printed return come from the packs (CY15): their header, messages and release manifest are bundled
// from tax-engine's resources until the pack registry (CY07) serves published bundles. The layout and its visual
// baseline moved to jurisdictions/bg (BgFormPrinter).
tasks.processResources {
    from(rootProject.file("services/tax-engine/src/main/resources")) {
        include("rulepacks/*/*/pack.yaml", "rulepacks/*/*/messages.yaml", "rulepacks/*/*/history/manifest.json")
    }
}

tasks.withType<Test>().configureEach {
    systemProperty("java.awt.headless", "true")
}

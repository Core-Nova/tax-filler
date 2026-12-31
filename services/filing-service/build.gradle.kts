plugins {
    id("taxfiller.spring-service")
}

dependencies {
    // TP05: producer tests validate the events the service builds against contracts/asyncapi/events.yaml
    testImplementation(libs.json.schema.validator)
    implementation(project(":libs:messaging"))
    // V48: the deletion of a firm or a client group (bg.taxfiller.records.erasure)
    implementation(project(":libs:records"))
    testImplementation(testFixtures(project(":libs:records")))
    // AC01: flag `accountant.taxpayer_access` through the shared flag client
    implementation(project(":libs:flags"))
    testImplementation(testFixtures(project(":libs:messaging")))
    // CY11: the details and identifier checks of a case's country come from its adapter, found through the registry
    // (never compiled against); the adapter reads the pack's details.yaml, bundled below
    implementation(project(":libs:jurisdiction"))
    runtimeOnly(project(":jurisdictions:bg"))
    // the synthetic Bulgarian test identities (testing.Synthetic); test fixtures only, never the adapter's classes
    testImplementation(testFixtures(project(":jurisdictions:bg")))
    // CY21: XT, the fictional test country (adapter and pack in its jar), for tests only
    testRuntimeOnly(project(":jurisdictions:xt"))
    // F02: typed clients of the hops in contracts/service-calls.yaml (tax-engine's deadlines), generated from the contracts
    implementation(project(":libs:contract-clients"))
    implementation(libs.snakeyaml)
    implementation("org.springframework.boot:spring-boot-starter-jdbc")
    implementation("org.flywaydb:flyway-core")
    implementation("org.flywaydb:flyway-database-postgresql")
    runtimeOnly("org.postgresql:postgresql")
}

// The details schema of each pack (CY11): header, details.yaml and release manifest bundled from tax-engine's resources,
// as submission-service bundles its texts, until the pack registry (CY07) serves published bundles; questions.yaml for
// the questions and documents.yaml for the document types the pack marks as health data (V35).
tasks.processResources {
    from(rootProject.file("services/tax-engine/src/main/resources")) {
        include(
            "rulepacks/*/*/pack.yaml",
            "rulepacks/*/*/details.yaml",
            "rulepacks/*/*/questions.yaml",
            "rulepacks/*/*/documents.yaml",
            "rulepacks/*/*/history/manifest.json",
        )
    }
}

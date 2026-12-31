plugins {
    id("taxfiller.spring-service")
}

// accounting-service (TX09): the bookkeeping data a firm keeps for its client entities (accounting profile, VAT ledgers,
// VAT months, what they were closed with) on the record pattern of libs/records. Tax rules are tax-engine's.
dependencies {
    // TP05: producer tests validate the events the service builds against contracts/asyncapi/events.yaml
    testImplementation(libs.json.schema.validator)
    implementation(project(":libs:records"))
    // V48: every table has a rule for the deletion of a firm or a client group
    testImplementation(testFixtures(project(":libs:records")))
    implementation(project(":libs:messaging"))
    implementation(project(":libs:flags"))
    // F02: practice-service (entities) and tax-engine (VAT rules) through the generated clients
    implementation(project(":libs:contract-clients"))
    implementation("org.springframework.boot:spring-boot-starter-jdbc")
    // TX24: the starting chart of accounts, the posting rules and their texts are YAML in the module (already used by libs/flags)
    implementation("org.yaml:snakeyaml")
    implementation("org.flywaydb:flyway-core")
    implementation("org.flywaydb:flyway-database-postgresql")
    // C18: /actuator/prometheus for the ServiceMonitor in deploy/platform/monitoring/monitors.yaml (version from the Spring Boot BOM)
    implementation("io.micrometer:micrometer-registry-prometheus")
    runtimeOnly("org.postgresql:postgresql")
}

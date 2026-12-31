plugins {
    id("taxfiller.spring-service")
}

// billing-service (AX10): the firm invoicing module (invoices with lines and VAT, numbering per firm, credit notes,
// extra work and write-offs) on the record pattern of libs/records. Platform billing is a later module.
dependencies {
    // TP05: producer tests validate the events the service builds against contracts/asyncapi/events.yaml
    testImplementation(libs.json.schema.validator)
    implementation(project(":libs:records"))
    // V48: every table has a rule for the deletion of a firm or a client group
    testImplementation(testFixtures(project(":libs:records")))
    implementation(project(":libs:messaging"))
    implementation(project(":libs:flags"))
    // F02: typed clients of the hops in contracts/service-calls.yaml (practice, identity), generated from the contracts
    implementation(project(":libs:contract-clients"))
    implementation("org.springframework.boot:spring-boot-starter-jdbc")
    implementation("org.flywaydb:flyway-core")
    implementation("org.flywaydb:flyway-database-postgresql")
    runtimeOnly("org.postgresql:postgresql")
}

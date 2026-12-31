plugins {
    id("taxfiller.spring-service")
}

// conversation-service (AX08): mailboxes, inbound e-mail, triage, threads, messages, firm e-mail, comments and templates on the record pattern of libs/records.
dependencies {
    // TP05: producer tests validate the events the service builds against contracts/asyncapi/events.yaml
    testImplementation(libs.json.schema.validator)
    implementation(project(":libs:records"))
    // V48: every table has a rule for the deletion of a firm or a client group
    testImplementation(testFixtures(project(":libs:records")))
    implementation(project(":libs:messaging"))
    implementation(project(":libs:flags"))
    implementation(project(":libs:contract-clients"))
    implementation("org.springframework.boot:spring-boot-starter-jdbc")
    // the firm's own e-mail to its clients (slice C): SMTP, Mailpit locally
    implementation("org.springframework.boot:spring-boot-starter-mail")
    implementation("org.flywaydb:flyway-core")
    implementation("org.flywaydb:flyway-database-postgresql")
    runtimeOnly("org.postgresql:postgresql")
}

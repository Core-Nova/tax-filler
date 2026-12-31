plugins {
    id("taxfiller.spring-service")
}

// work-service (AX07): the firm's work (jobs, tasks, checklists, ...) on the record pattern of libs/records.
dependencies {
    // TP05: producer tests validate the events the service builds against contracts/asyncapi/events.yaml
    testImplementation(libs.json.schema.validator)
    implementation(project(":libs:records"))
    // V48: every table has a rule for the deletion of a firm or a client group
    testImplementation(testFixtures(project(":libs:records")))
    // TX04: the ready-made services
    implementation(project(":libs:service-catalogue"))
    implementation(project(":libs:messaging"))
    implementation(project(":libs:flags"))
    implementation(project(":libs:contract-clients"))
    implementation("org.springframework.boot:spring-boot-starter-jdbc")
    implementation("org.flywaydb:flyway-core")
    implementation("org.flywaydb:flyway-database-postgresql")
    runtimeOnly("org.postgresql:postgresql")
}

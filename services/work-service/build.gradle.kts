plugins {
    id("taxfiller.spring-service")
}

// work-service (AX07): the firm's work (jobs, tasks, checklists, ...) on the record pattern of libs/records.
dependencies {
    implementation(project(":libs:records"))
    implementation(project(":libs:messaging"))
    implementation(project(":libs:flags"))
    implementation(project(":libs:contract-clients"))
    implementation("org.springframework.boot:spring-boot-starter-jdbc")
    implementation("org.flywaydb:flyway-core")
    implementation("org.flywaydb:flyway-database-postgresql")
    runtimeOnly("org.postgresql:postgresql")
}

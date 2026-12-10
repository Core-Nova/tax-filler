plugins {
    id("taxfiller.spring-service")
}

// insights-service (AX12): read models of the firm workspace fed by events (Today counts per member; reports,
// planner and search in slice B), rebuildable from the streams. Read only: it owns no records of its own.
dependencies {
    implementation(project(":libs:records"))
    implementation(project(":libs:messaging"))
    implementation(project(":libs:flags"))
    implementation("org.springframework.boot:spring-boot-starter-jdbc")
    implementation("org.flywaydb:flyway-core")
    implementation("org.flywaydb:flyway-database-postgresql")
    runtimeOnly("org.postgresql:postgresql")
}

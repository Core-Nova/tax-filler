plugins {
    id("taxfiller.spring-service")
}

// compliance-service (AX09): AML (ЗМИП) files per client group (answers and rating, checks, beneficial owners,
// document references, partner approval, review dates) on the record pattern of libs/records.
dependencies {
    implementation(project(":libs:records"))
    implementation(project(":libs:messaging"))
    implementation(project(":libs:flags"))
    implementation("org.springframework.boot:spring-boot-starter-jdbc")
    implementation("org.flywaydb:flyway-core")
    implementation("org.flywaydb:flyway-database-postgresql")
    runtimeOnly("org.postgresql:postgresql")
}

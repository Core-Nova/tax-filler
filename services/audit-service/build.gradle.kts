plugins {
    id("taxfiller.spring-service")
}

dependencies {
    implementation(project(":libs:messaging"))
    // V48: answers and confirms the deletion of a firm or a client group (bg.taxfiller.records.erasure)
    implementation(project(":libs:records"))
    testImplementation(testFixtures(project(":libs:records")))
    // OP01c: the flag client libs/web's error reporter asks for `ops.error_reporting`
    implementation(project(":libs:flags"))
    testImplementation(testFixtures(project(":libs:messaging")))
    implementation("org.springframework.boot:spring-boot-starter-jdbc")
    implementation("org.flywaydb:flyway-core")
    implementation("org.flywaydb:flyway-database-postgresql")
    runtimeOnly("org.postgresql:postgresql")
}

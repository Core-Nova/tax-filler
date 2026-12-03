plugins {
    id("taxfiller.spring-service")
}

dependencies {
    implementation(project(":libs:validation"))
    implementation(project(":libs:messaging"))
    testImplementation(testFixtures(project(":libs:messaging")))
    implementation("org.springframework.boot:spring-boot-starter-jdbc")
    implementation("org.flywaydb:flyway-core")
    implementation("org.flywaydb:flyway-database-postgresql")
    runtimeOnly("org.postgresql:postgresql")
}

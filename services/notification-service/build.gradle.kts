plugins {
    id("taxfiller.spring-service")
}

dependencies {
    implementation(project(":libs:messaging"))
    testImplementation(testFixtures(project(":libs:messaging")))
    implementation("org.springframework.boot:spring-boot-starter-jdbc")
    implementation("org.springframework.boot:spring-boot-starter-mail")
    implementation("org.flywaydb:flyway-core")
    implementation("org.flywaydb:flyway-database-postgresql")
    runtimeOnly("org.postgresql:postgresql")
}

// Email templates live next to the code (templates/<name>/...) and ship inside the jar under templates/.
tasks.processResources {
    from("templates") { into("templates") }
}

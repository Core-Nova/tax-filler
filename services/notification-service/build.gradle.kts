plugins {
    id("taxfiller.spring-service")
}

dependencies {
    // TP05: producer tests validate the events the service builds against contracts/asyncapi/events.yaml
    testImplementation(libs.json.schema.validator)
    implementation(project(":libs:messaging"))
    // V48: the deletion of a firm or a client group (bg.taxfiller.records.erasure)
    implementation(project(":libs:records"))
    testImplementation(testFixtures(project(":libs:records")))
    implementation(project(":libs:contract-clients"))
    // AX11: the flag firm.notifications
    implementation(project(":libs:flags"))
    testImplementation(testFixtures(project(":libs:messaging")))
    implementation("org.springframework.boot:spring-boot-starter-jdbc")
    implementation("org.springframework.boot:spring-boot-starter-mail")
    implementation("org.flywaydb:flyway-core")
    implementation("org.flywaydb:flyway-database-postgresql")
    runtimeOnly("org.postgresql:postgresql")
}

// Email templates (templates/<name>/...) and the notification catalogue (catalogue/notifications.yaml) live next to
// the code and ship inside the jar under templates/ and catalogue/.
tasks.processResources {
    from("templates") { into("templates") }
    from("catalogue") { into("catalogue") }
}

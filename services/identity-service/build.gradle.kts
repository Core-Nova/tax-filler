plugins {
    id("taxfiller.spring-service")
}

dependencies {
    // TP05: producer tests validate the events the service builds against contracts/asyncapi/events.yaml
    testImplementation(libs.json.schema.validator)
    implementation("org.springframework.boot:spring-boot-starter-security")
    implementation("org.springframework.boot:spring-boot-starter-oauth2-authorization-server")
    implementation("org.springframework.boot:spring-boot-starter-oauth2-resource-server")
    // GS04: sign in with Google, identity-service as an OpenID Connect client (ADR 0002)
    implementation("org.springframework.boot:spring-boot-starter-oauth2-client")
    implementation("org.springframework.boot:spring-boot-starter-jdbc")
    implementation(project(":libs:messaging"))
    implementation(project(":libs:flags"))
    implementation(project(":libs:records"))
    // V48: every table has a rule for the deletion of a firm or a client group
    testImplementation(testFixtures(project(":libs:records")))
    testImplementation(testFixtures(project(":libs:messaging")))
    implementation("org.flywaydb:flyway-core")
    implementation("org.flywaydb:flyway-database-postgresql")
    implementation("org.bouncycastle:bcprov-jdk18on:1.78.1")
    runtimeOnly("org.postgresql:postgresql")

    testImplementation("org.springframework.security:spring-security-test")
}

// V05: the legal documents (docs/legal) are packaged at build time under `legal/` on the classpath, with versions.yaml,
// the one place their versions are written. identity serves them at GET /v1/legal/{document} and records the same
// version with each consent; LegalConfig refuses to start when a listed document or language is missing.
tasks.processResources {
    from(rootProject.layout.projectDirectory.dir("docs/legal")) {
        include("versions.yaml", "*.bg.md", "*.en.md")
        into("legal")
    }
}

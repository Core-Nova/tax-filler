plugins {
    id("taxfiller.spring-library")
    `java-test-fixtures`
}

// The record pattern of the firm services (AX05): envelope, state machine, locks, history, merge patch, If-Match,
// idempotency, firm row-level security and the client_access projection. See README.md.
dependencies {
    api(project(":libs:web"))
    // V48: the deletion of a firm or a client group (bg.taxfiller.records.erasure) reads and writes events
    api(project(":libs:messaging"))
    implementation(project(":libs:common"))
    api("org.springframework.boot:spring-boot-starter-jdbc")
    implementation("com.fasterxml.jackson.module:jackson-module-kotlin")

    testImplementation("org.springframework.boot:spring-boot-starter-test")
    testRuntimeOnly("org.postgresql:postgresql")
    testImplementation(testFixtures(project(":libs:messaging")))

    // ErasureCoverage: every table of a service has a rule, and every rule deletes what it should (V48)
    testFixturesImplementation(project(":libs:common"))
    testFixturesImplementation("com.fasterxml.jackson.core:jackson-databind")
    testFixturesImplementation("org.springframework.boot:spring-boot-starter-jdbc")
    testFixturesImplementation(platform(org.springframework.boot.gradle.plugin.SpringBootPlugin.BOM_COORDINATES))
}

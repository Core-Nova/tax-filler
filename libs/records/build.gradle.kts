plugins {
    id("taxfiller.spring-library")
}

// The record pattern of the firm services (AX05): envelope, state machine, locks, history, merge patch, If-Match,
// idempotency, firm row-level security and the client_access projection. See README.md.
dependencies {
    api(project(":libs:web"))
    api("org.springframework.boot:spring-boot-starter-jdbc")
    implementation("com.fasterxml.jackson.module:jackson-module-kotlin")

    testImplementation("org.springframework.boot:spring-boot-starter-test")
    testRuntimeOnly("org.postgresql:postgresql")
}

// C17: Kotlin server stubs (one `<OperationId>Endpoint` interface per operation, with its Spring Web mapping) generated
// from contracts/openapi by scripts/contract-servers.mjs (committed; `pnpm contracts:check` fails when they drift).
// The data classes are libs/contract-clients' where it has them, so a server and its callers share one type. See README.md.
plugins {
    id("taxfiller.spring-library")
}

dependencies {
    // The DTOs the clients already hold, in the same packages; spring-web (mapping annotations, ResponseEntity) and the
    // Jackson annotations come with it as api.
    api(project(":libs:contract-clients"))
    // @DateTimeFormat of date query parameters (spring-context); a web service has it anyway.
    compileOnly("org.springframework:spring-context")

    testImplementation("org.springframework:spring-webmvc")
    testImplementation("org.springframework:spring-test")
    testImplementation("jakarta.servlet:jakarta.servlet-api")
    testImplementation("com.fasterxml.jackson.module:jackson-module-kotlin")
    testImplementation("com.fasterxml.jackson.datatype:jackson-datatype-jsr310")
    testImplementation("org.jetbrains.kotlin:kotlin-reflect")
}

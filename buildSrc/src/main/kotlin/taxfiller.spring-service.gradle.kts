import taxfiller.registerModuleBoundaryCheck

// A runnable Spring Boot service.
plugins {
    id("taxfiller.spring-library")
    id("org.springframework.boot")
}

// Services may depend on shared libraries (:libs:*), never on each other; country adapters (:jurisdictions:*) only as
// runtimeOnly (CY04: found through JurisdictionRegistry, never compiled against).
registerModuleBoundaryCheck(
    forbiddenPrefix = ":services:",
    rule = "Services may depend on shared libraries (:libs:*), never on each other, and on country adapters " +
        "(:jurisdictions:*) only as runtimeOnly. Move shared code into a :libs: module, or talk over HTTP/events.",
    runtimeOnlyPrefix = ":jurisdictions:",
)

dependencies {
    "implementation"(project(":libs:common"))
    "implementation"(project(":libs:security"))
    "implementation"(project(":libs:web"))
    "implementation"("org.springframework.boot:spring-boot-starter-web")
    "implementation"("org.springframework.boot:spring-boot-starter-actuator")
    "implementation"("org.springframework.boot:spring-boot-starter-validation")
    "implementation"("com.fasterxml.jackson.module:jackson-module-kotlin")
    "implementation"("org.jetbrains.kotlin:kotlin-reflect")
    "testImplementation"("org.springframework.boot:spring-boot-starter-test")
    "testImplementation"(testFixtures(project(":libs:security")))
    "testImplementation"(project(":libs:testing"))
    // AX03: the service's OpenAPI, served in tests only (MockMvc `/v3/api-docs`) and compared with its contract
    // file by ServedContract. Not on the runtime classpath, so no environment serves it.
    "testImplementation"("org.springdoc:springdoc-openapi-starter-webmvc-api:2.6.0")
}

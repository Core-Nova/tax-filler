import taxfiller.registerModuleBoundaryCheck
import taxfiller.registerTestOnlyClasspathCheck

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

// CY21: fictional test countries (:jurisdictions:x?, XT) may only be test dependencies; the runtime class path, which
// the boot jar and the image hold, is checked to contain none.
registerTestOnlyClasspathCheck()

dependencies {
    "implementation"(project(":libs:common"))
    "implementation"(project(":libs:security"))
    "implementation"(project(":libs:web"))
    "implementation"("org.springframework.boot:spring-boot-starter-web")
    "implementation"("org.springframework.boot:spring-boot-starter-actuator")
    "implementation"("org.springframework.boot:spring-boot-starter-validation")
    "implementation"("com.fasterxml.jackson.module:jackson-module-kotlin")
    "implementation"("org.jetbrains.kotlin:kotlin-reflect")
    // C20: traces through Micrometer Tracing and OpenTelemetry, exported over OTLP. Off unless an endpoint is set
    // (bg.taxfiller.web.tracing.TracingEnvironment, docs/engineering/tracing.md); versions from the Spring Boot BOM.
    "implementation"("io.micrometer:micrometer-tracing-bridge-otel")
    "implementation"("io.opentelemetry:opentelemetry-exporter-otlp")
    "testImplementation"("org.springframework.boot:spring-boot-starter-test")
    "testImplementation"(testFixtures(project(":libs:security")))
    "testImplementation"(project(":libs:testing"))
    // AX03: the service's OpenAPI, served in tests only (MockMvc `/v3/api-docs`) and compared with its contract
    // file by ServedContract. Not on the runtime classpath, so no environment serves it.
    "testImplementation"("org.springdoc:springdoc-openapi-starter-webmvc-api:2.10.3")
}

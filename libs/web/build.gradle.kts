plugins {
    id("taxfiller.spring-library")
}

dependencies {
    api(project(":libs:security"))
    api(platform(org.springframework.boot.gradle.plugin.SpringBootPlugin.BOM_COORDINATES))
    api("org.springframework.boot:spring-boot-starter-web")
    implementation("com.fasterxml.jackson.module:jackson-module-kotlin")
    implementation("org.jetbrains.kotlin:kotlin-reflect")
    // Counters of decision records (PV08); the version comes from the Spring Boot BOM.
    implementation("io.micrometer:micrometer-core")
    // Y12: /actuator/prometheus in every service that uses this library (bg.taxfiller.web.metrics); BOM version
    runtimeOnly(libs.micrometer.prometheus)
    // OpenApiDocsConfiguration (AX03) runs only where a service's tests put springdoc on the classpath.
    compileOnly("org.springdoc:springdoc-openapi-starter-common:2.6.0")
    // C20: the span redaction (TracingAutoConfiguration) runs only where a service has the OpenTelemetry SDK (the
    // spring-service convention plugin adds it with the Micrometer Tracing bridge).
    compileOnly("io.opentelemetry:opentelemetry-sdk-trace")

    testImplementation("org.springframework.boot:spring-boot-starter-test")
    testImplementation(testFixtures(project(":libs:security")))
    // C20: a service's tracing set-up (as the spring-service convention plugin gives it) for TracingContextTest
    testImplementation("org.springframework.boot:spring-boot-starter-actuator")
    testImplementation("io.micrometer:micrometer-tracing-bridge-otel")
    testImplementation("io.opentelemetry:opentelemetry-exporter-otlp")
}

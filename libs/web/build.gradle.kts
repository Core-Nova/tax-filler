plugins {
    id("taxfiller.spring-library")
}

dependencies {
    api(project(":libs:security"))
    // V48: ErasedScope, the refusal to write a row of a deleted firm or client group
    implementation(project(":libs:common"))
    api(platform(org.springframework.boot.gradle.plugin.SpringBootPlugin.BOM_COORDINATES))
    api("org.springframework.boot:spring-boot-starter-web")
    implementation("com.fasterxml.jackson.module:jackson-module-kotlin")
    implementation("org.jetbrains.kotlin:kotlin-reflect")
    // Counters of decision records (PV08); the version comes from the Spring Boot BOM.
    implementation("io.micrometer:micrometer-core")
    // Y12: /actuator/prometheus in every service that uses this library (bg.taxfiller.web.metrics); BOM version
    runtimeOnly(libs.micrometer.prometheus)
    // OpenApiDocsConfiguration (AX03) runs only where a service's tests put springdoc on the classpath.
    compileOnly("org.springdoc:springdoc-openapi-starter-common:2.10.3")
    // C20: the span redaction (TracingAutoConfiguration) runs only where a service has the OpenTelemetry SDK (the
    // spring-service convention plugin adds it with the Micrometer Tracing bridge).
    compileOnly("io.opentelemetry:opentelemetry-sdk-trace")
    // OP01c: the flag `ops.error_reporting` is read through a service's flag client where the service has one
    // (bg.taxfiller.web.errors.FlagSwitchAutoConfiguration); services without libs/flags never report.
    compileOnly(project(":libs:flags"))
    // OP01c: failed NATS deliveries are reported where a service has libs/messaging (DeliveryFailureAutoConfiguration).
    compileOnly(project(":libs:messaging"))

    testImplementation("org.springframework.boot:spring-boot-starter-test")
    testImplementation(testFixtures(project(":libs:security")))
    // C20: a service's tracing set-up (as the spring-service convention plugin gives it) for TracingContextTest
    testImplementation("org.springframework.boot:spring-boot-starter-actuator")
    testImplementation("io.micrometer:micrometer-tracing-bridge-otel")
    testImplementation("io.opentelemetry:opentelemetry-exporter-otlp")
    testImplementation(project(":libs:flags"))
    testImplementation(project(":libs:messaging"))
}

// OP01c: the error reporter scrubs with the log pipeline's patterns (deploy/platform/monitoring/log-patterns.json, owned
// by scripts/log-pii-patterns.mjs). The service images are built without the deploy folder, so the library ships a copy
// in its resources; LogPatternsCopyTest fails when the copy differs from the source, and this task refreshes it.
val logPatternsSource = rootProject.file("deploy/platform/monitoring/log-patterns.json")

tasks.register<Copy>("syncLogPatterns") {
    description = "Copies deploy/platform/monitoring/log-patterns.json into this library's resources (OP01c)."
    from(logPatternsSource)
    into(layout.projectDirectory.dir("src/main/resources/taxfiller/errors"))
}

tasks.test {
    systemProperty("repo.root", rootProject.projectDir.absolutePath)
}

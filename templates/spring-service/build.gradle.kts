plugins {
    id("taxfiller.spring-service")
}

// __name__ (made from templates/spring-service): one example record behind controller -> service -> repository, its
// access decisions recorded through the outbox, one flagged endpoint. Replace the example with the service's own records.
dependencies {
    implementation(project(":libs:messaging"))
    implementation(project(":libs:flags"))
    implementation("org.springframework.boot:spring-boot-starter-jdbc")
    implementation("org.flywaydb:flyway-core")
    implementation("org.flywaydb:flyway-database-postgresql")
    // C18: /actuator/prometheus for the ServiceMonitor in deploy/platform/monitoring/monitors.yaml (version from the Spring Boot BOM)
    implementation("io.micrometer:micrometer-registry-prometheus")
    runtimeOnly("org.postgresql:postgresql")
}

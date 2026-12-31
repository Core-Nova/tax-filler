plugins {
    id("taxfiller.kotlin-library")
    `java-test-fixtures`
}

dependencies {
    api(libs.jnats)
    api(libs.slf4j.api)
    // V48: ErasedScope, the refusal to write a row of a deleted firm or client group
    implementation(project(":libs:common"))
    // DecisionRecorder and DecisionRecord (PV08): the outbox writes access decisions as audit.decision.v1.
    // RevokedGrants (PV11): RevokedGrantCache is what PermissionGuard reads.
    api(project(":libs:security"))
    // Reads the payload of identity.grant.revoked.v1 (RevokedGrantCache); the version Spring Boot also manages.
    implementation(libs.jackson.kotlin)
    // OP19: outbox, consumer and connection meters (MessagingMetrics); the version comes from the Spring Boot BOM, as in libs/web.
    implementation(platform(org.springframework.boot.gradle.plugin.SpringBootPlugin.BOM_COORDINATES))
    implementation("io.micrometer:micrometer-core")
}

// PV15: the event version table ships inside the jar (EventVersions), so publishers stamp the contract's numbers.
tasks.processResources {
    from(rootProject.file("contracts/events/versions.yaml")) { into("events") }
}

tasks.test {
    systemProperty("repo.root", rootProject.projectDir.absolutePath)
}

// FutureEvents (PV15b): the tolerant-reader sample payloads every consumer's test uses.
dependencies {
    testFixturesImplementation(libs.jackson.kotlin)
}

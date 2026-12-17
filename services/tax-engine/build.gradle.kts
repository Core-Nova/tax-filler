plugins {
    id("taxfiller.spring-service")
    id("info.solidsoft.pitest") version "1.15.0"
}

dependencies {
    implementation("com.fasterxml.jackson.dataformat:jackson-dataformat-yaml")
    // CY03: the country-neutral adapter interfaces and JurisdictionRegistry. Adapters join as runtimeOnly only
    // (verifyModuleBoundaries refuses any other configuration; ArchitectureTest refuses any use of an adapter package).
    implementation(project(":libs:jurisdiction"))
    // CY04: the Bulgarian adapter, found with ServiceLoader (taxfiller.engine.countries / ENGINE_COUNTRIES).
    runtimeOnly(project(":jurisdictions:bg"))
    // CY21: XT, the fictional test country (adapter and pack rulepacks/XT/2026 in its jar), for tests only: XtCountryTest
    // serves it with ENGINE_COUNTRIES=BG,XT and no change to this service. Never runtimeOnly (verifyModuleBoundaries).
    testRuntimeOnly(project(":jurisdictions:xt"))
    // CY07: the pack registry (PostgreSQL, Flyway), the outbox for the decision records of its staff endpoints, the
    // per-country flags (jurisdiction.<cc>_enabled) and the bundle store (S3, AWS SDK over the JDK's URL connection).
    implementation(project(":libs:messaging"))
    implementation(project(":libs:flags"))
    implementation("org.springframework.boot:spring-boot-starter-jdbc")
    implementation("org.flywaydb:flyway-core")
    implementation("org.flywaydb:flyway-database-postgresql")
    runtimeOnly("org.postgresql:postgresql")
    implementation(platform("software.amazon.awssdk:bom:2.29.52"))
    implementation("software.amazon.awssdk:s3") {
        exclude(group = "software.amazon.awssdk", module = "netty-nio-client")
        exclude(group = "software.amazon.awssdk", module = "apache-client")
    }
    implementation("software.amazon.awssdk:url-connection-client")
}

// Mutation testing of the engine core (H27). Slow, so it is NOT part of `check`:
//   .\gradlew.bat :services:tax-engine:pitest      (report in build/reports/pitest/index.html)
// The rule code moved to jurisdictions/bg in CY04 and is mutation-tested there (:jurisdictions:bg:pitest); here the
// condition evaluator of the interview remains. Threshold to be measured again on this smaller target.
pitest {
    pitestVersion.set("1.17.0")
    junit5PluginVersion.set("1.2.1")
    targetClasses.set(listOf("bg.taxfiller.engine.Conditions*"))
    excludedClasses.set(listOf("bg.taxfiller.engine.config.*", "bg.taxfiller.engine.controller.*", "*Test*"))
    targetTests.set(listOf("bg.taxfiller.engine.InterviewTest", "bg.taxfiller.engine.PackVersionsTest"))
    threads.set(4)
    outputFormats.set(listOf("HTML", "XML"))
    timestampedReports.set(false)
}

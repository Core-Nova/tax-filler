// Shared conventions for every Kotlin module: JDK 21, strict compiler, JUnit 5, Kotest, ktlint.
import org.jetbrains.kotlin.gradle.dsl.JvmTarget
import kotlinx.kover.gradle.plugin.dsl.AggregationType
import kotlinx.kover.gradle.plugin.dsl.CoverageUnit
import taxfiller.CoverageMinimums
import taxfiller.registerModuleBoundaryCheck

plugins {
    kotlin("jvm")
    id("org.jlleitschuh.gradle.ktlint")
    id("io.gitlab.arturbosch.detekt")
    id("org.jetbrains.kotlinx.kover")
}

// Libraries and country adapters may depend on libraries, never on services.
if (project.path.startsWith(":libs:") || project.path.startsWith(":jurisdictions:")) {
    registerModuleBoundaryCheck(
        forbiddenPrefix = ":services:",
        rule = "Shared libraries (:libs:*) and country adapters (:jurisdictions:*) must not depend on services (:services:*).",
    )
}

group = "bg.taxfiller"
version = "0.1.0"

kotlin {
    jvmToolchain(21)
    compilerOptions {
        jvmTarget.set(JvmTarget.JVM_21)
        allWarningsAsErrors.set(true)
        freeCompilerArgs.add("-Xjsr305=strict")
    }
}

val libs = extensions.getByType<VersionCatalogsExtension>().named("libs")

dependencies {
    "testImplementation"(libs.findLibrary("junit-jupiter").get())
    "testImplementation"(libs.findLibrary("kotest-assertions").get())
    "testImplementation"(libs.findLibrary("kotest-property").get())
    "testImplementation"(libs.findLibrary("coroutines-core").get())
    "testRuntimeOnly"("org.junit.platform:junit-platform-launcher")
    // Project rules for the code guidelines (NoLocalFunction); see tools/detekt-rules.
    "detektPlugins"(project(":tools:detekt-rules"))
}

// Code guidelines: function length, nesting, parameter count, no local functions, plus detekt defaults
// (cognitive complexity 15, potential-bugs, coroutines, exceptions, performance).
// Existing violations are frozen in <module>/detekt-baseline.xml; the baseline may only shrink.
detekt {
    buildUponDefaultConfig = true // detekt defaults, then the overrides in config/detekt/detekt.yml
    config.setFrom(rootProject.file("config/detekt/detekt.yml"))
    baseline = file("detekt-baseline.xml")
    parallel = true
}

tasks.named("check") { dependsOn("detekt") }

tasks.withType<Test>().configureEach {
    useJUnitPlatform()
    // `-PfreezeArchitecture` lets the ArchUnit freeze store be (re)created; see libs/testing.
    systemProperty("archunit.freeze.create", providers.gradleProperty("freezeArchitecture").isPresent.toString())
    // Connection budget of tests (libs/testing/README.md): every Spring test context has its own pool on the one shared
    // local PostgreSQL (max_connections 400). Test JVM system properties win over a service's application.properties,
    // production config is untouched. Per JVM at most cache size x pool size = 8 x 3 = 24 connections.
    systemProperty("spring.datasource.hikari.maximum-pool-size", "3")
    systemProperty("spring.datasource.hikari.minimum-idle", "0")
    systemProperty("spring.datasource.hikari.idle-timeout", "10000")
    // many contexts share one busy server here: wait longer than the 5 s of a deployed service
    systemProperty("spring.datasource.hikari.connection-timeout", "30000")
    systemProperty("spring.test.context.cache.maxSize", "8")
    // One test JVM per module at a time: Gradle's own --max-workers decides how many modules run side by side.
    maxParallelForks = 1
    testLogging {
        events("failed", "skipped")
        showStandardStreams = false
    }
}

ktlint {
    version.set("1.3.1")
}

// TP03: Kover. The minimum of a module is the one of its type in docs/engineering/service-types.yaml (`coverage:`), or
// its entry in `coverage-exceptions:` with the figure measured on the day it was recorded; Kover measures lines and
// branches (it has no statement or function figure). The minimum is enforced by koverVerify (part of `check`) only in CI
// or with -Pcoverage, so a module not yet measured does not fail everyone's local check; `koverXmlReport` is what CI publishes.
val enforceCoverage = providers.environmentVariable("CI").isPresent || providers.gradleProperty("coverage").isPresent
CoverageMinimums.forProject(rootProject.projectDir, project.path)?.takeIf { enforceCoverage }?.let { minimum ->
    kover.reports.verify.rule("coverage minimum of the module type") {
        bound {
            minValue = minimum.lines
            coverageUnits = CoverageUnit.LINE
            aggregationForGroup = AggregationType.COVERED_PERCENTAGE
        }
        bound {
            minValue = minimum.branches
            coverageUnits = CoverageUnit.BRANCH
            aggregationForGroup = AggregationType.COVERED_PERCENTAGE
        }
    }
}

// Shared conventions for every Kotlin module: JDK 21, strict compiler, JUnit 5, Kotest, ktlint.
import org.jetbrains.kotlin.gradle.dsl.JvmTarget
import taxfiller.registerModuleBoundaryCheck

plugins {
    kotlin("jvm")
    id("org.jlleitschuh.gradle.ktlint")
}

// Libraries may depend on other libraries, never on services.
if (project.path.startsWith(":libs:")) {
    registerModuleBoundaryCheck(
        forbiddenPrefix = ":services:",
        rule = "Shared libraries (:libs:*) must not depend on services (:services:*).",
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
}

tasks.withType<Test>().configureEach {
    useJUnitPlatform()
    testLogging {
        events("failed", "skipped")
        showStandardStreams = false
    }
}

ktlint {
    version.set("1.3.1")
}

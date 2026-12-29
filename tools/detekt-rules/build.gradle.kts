// Custom detekt rules for the code guidelines. Independent of buildSrc conventions: applies no
// convention plugin, so the rules module is not itself checked by the rules it provides.
import org.jetbrains.kotlin.gradle.dsl.JvmTarget

plugins {
    kotlin("jvm")
    // CI asks every module for koverXmlReport; there is no minimum here (tools have no type in service-types.yaml)
    id("org.jetbrains.kotlinx.kover")
}

kotlin {
    jvmToolchain(21)
    compilerOptions {
        jvmTarget.set(JvmTarget.JVM_21)
    }
}

dependencies {
    compileOnly("io.gitlab.arturbosch.detekt:detekt-api:1.23.7")
    testImplementation("io.gitlab.arturbosch.detekt:detekt-test:1.23.7")
    testImplementation(libs.junit.jupiter)
    testRuntimeOnly("org.junit.platform:junit-platform-launcher")
}

tasks.withType<Test>().configureEach {
    useJUnitPlatform()
}

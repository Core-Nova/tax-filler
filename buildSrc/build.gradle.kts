plugins {
    `kotlin-dsl`
}

repositories {
    mavenCentral()
    gradlePluginPortal()
}

dependencies {
    implementation("org.jetbrains.kotlin:kotlin-gradle-plugin:2.0.21")
    implementation("org.jetbrains.kotlin:kotlin-allopen:2.0.21")
    implementation("org.jlleitschuh.gradle:ktlint-gradle:12.1.1")
    implementation("io.gitlab.arturbosch.detekt:detekt-gradle-plugin:1.23.7")
    implementation("org.springframework.boot:spring-boot-gradle-plugin:3.3.5")
    // TP03: coverage (Kover) in the convention plugin; the minimums are read from docs/engineering/service-types.yaml
    implementation("org.jetbrains.kotlinx:kover-gradle-plugin:0.9.1")
    implementation("org.yaml:snakeyaml:2.2")
    constraints {
        // a transitive of Kover's HTML report; 2.3.32 has GHSA-27j2-h3m2-8237
        implementation("org.freemarker:freemarker:2.3.35")
    }
}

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
    implementation("org.springframework.boot:spring-boot-gradle-plugin:3.5.16")
    // TP03: coverage (Kover) in the convention plugin; the minimums are read from docs/engineering/service-types.yaml
    implementation("org.jetbrains.kotlinx:kover-gradle-plugin:0.9.1")
    implementation("org.yaml:snakeyaml:2.4")
    constraints {
        // a transitive of Kover's HTML report; 2.3.32 has GHSA-27j2-h3m2-8237
        implementation("org.freemarker:freemarker:2.3.35")
        // transitives of the Spring Boot plugin (its image builder, not used here): httpcore5 5.3.6 has GHSA-hf6x-8p5f-cgmf
        // and GHSA-v3jc-474w-2wm6, httpclient5 5.5.2 has GHSA-72q8-9rgw-5g6j, jackson 2.21.4 the advisories listed in gradle/libs.versions.toml
        implementation("org.apache.httpcomponents.client5:httpclient5:5.6.4")
        implementation("org.apache.httpcomponents.core5:httpcore5:5.4.4")
        implementation("org.apache.httpcomponents.core5:httpcore5-h2:5.4.4")
        implementation("com.fasterxml.jackson.core:jackson-databind:2.21.10")
        implementation("com.fasterxml.jackson.core:jackson-core:2.21.10")
    }
}

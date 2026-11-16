plugins {
    id("taxfiller.spring-library")
}

dependencies {
    api(libs.openfeature.sdk)
    api(project(":libs:messaging"))
    implementation("org.yaml:snakeyaml")
    implementation("com.fasterxml.jackson.module:jackson-module-kotlin")
    implementation("org.jetbrains.kotlin:kotlin-reflect")
}

// The registry ships inside the jar, so every service has the code defaults (flags/registry.yaml) at hand
// when admin-service is down. The test vectors are shared with packages/flags and read from the repository.
tasks.processResources {
    from(rootProject.file("flags/registry.yaml")) { into("flags") }
}

tasks.test {
    systemProperty("flags.dir", rootProject.file("flags").absolutePath)
}

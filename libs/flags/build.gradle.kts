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
// A missing registry fails the build: Gradle would otherwise pack nothing and the image would start on empty defaults.
tasks.processResources {
    val registry = rootProject.file("flags/registry.yaml")
    doFirst { check(registry.isFile) { "flags/registry.yaml is missing: COPY flags into the build context (Dockerfile)" } }
    from(registry) { into("flags") }
}

tasks.test {
    systemProperty("flags.dir", rootProject.file("flags").absolutePath)
}

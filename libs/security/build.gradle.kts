plugins {
    id("taxfiller.kotlin-library")
    `java-test-fixtures`
}

dependencies {
    api(libs.nimbus.jose)
    // Counts of the key rotation job (P07); never a value.
    implementation(libs.slf4j.api)
    testFixturesApi(libs.nimbus.jose)
    // Reads the shared decision vectors (contracts/permissions/vectors.yaml); same version Spring Boot manages.
    testImplementation(libs.snakeyaml)
}

// The decision vectors are shared with packages/authz and docscan.authz and read from the repository.
val permissionsDir = rootProject.file("contracts/permissions")

tasks.test {
    inputs.dir(permissionsDir).withPathSensitivity(PathSensitivity.RELATIVE)
    systemProperty("permissions.dir", permissionsDir.absolutePath)
}

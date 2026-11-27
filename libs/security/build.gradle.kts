plugins {
    id("taxfiller.kotlin-library")
    `java-test-fixtures`
}

dependencies {
    api(libs.nimbus.jose)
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

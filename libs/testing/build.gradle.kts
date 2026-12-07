plugins {
    id("taxfiller.kotlin-library")
}

dependencies {
    // Services use this library from tests only; ArchUnit is part of its API surface.
    api("com.tngtech.archunit:archunit:1.3.0")
    // ServedContract (AX03) reads the served OpenAPI (JSON) and the contract file (YAML).
    implementation("com.fasterxml.jackson.core:jackson-databind:${libs.versions.jackson.get()}")
    implementation("com.fasterxml.jackson.dataformat:jackson-dataformat-yaml:${libs.versions.jackson.get()}")
}

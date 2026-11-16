plugins {
    id("taxfiller.kotlin-library")
}

dependencies {
    // Services use this library from tests only; ArchUnit is part of its API surface.
    api("com.tngtech.archunit:archunit:1.3.0")
}

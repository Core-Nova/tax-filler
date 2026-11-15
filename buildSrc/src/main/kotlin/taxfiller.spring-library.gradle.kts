// A Kotlin library that uses Spring: adds the Spring compiler plugin and the Spring Boot BOM.
plugins {
    id("taxfiller.kotlin-library")
    kotlin("plugin.spring")
}

dependencies {
    "implementation"(platform(org.springframework.boot.gradle.plugin.SpringBootPlugin.BOM_COORDINATES))
    "testImplementation"(platform(org.springframework.boot.gradle.plugin.SpringBootPlugin.BOM_COORDINATES))
}

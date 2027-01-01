// A Kotlin library that uses Spring: adds the Spring compiler plugin and the Spring Boot BOM.
plugins {
    id("taxfiller.kotlin-library")
    kotlin("plugin.spring")
}

val libs = extensions.getByType<VersionCatalogsExtension>().named("libs")

dependencies {
    "implementation"(platform(org.springframework.boot.gradle.plugin.SpringBootPlugin.BOM_COORDINATES))
    "testImplementation"(platform(org.springframework.boot.gradle.plugin.SpringBootPlugin.BOM_COORDINATES))
}

// Versions above the BOM's because of security advisories: the list and the reasons are in gradle/libs.versions.toml.
// On `api`, so that they also hold for what a module exposes and for its test fixtures.
fun raiseVersions(configuration: String) =
    dependencies {
        configuration(platform(libs.findLibrary("jackson-bom").get()))
        constraints {
            for (name in listOf("tomcat-core", "tomcat-el", "tomcat-websocket", "postgresql")) {
                configuration(libs.findLibrary(name).get())
            }
        }
    }

raiseVersions("api")
plugins.withId("java-test-fixtures") { raiseVersions("testFixturesApi") }

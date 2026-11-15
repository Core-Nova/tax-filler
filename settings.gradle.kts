rootProject.name = "tax-filler"

dependencyResolutionManagement {
    repositories {
        mavenCentral()
    }
}

include(
    "libs:validation",
    "libs:common",
    "libs:security",
    "libs:web",
    "services:identity-service",
    "services:tax-engine",
    "services:filing-service",
)

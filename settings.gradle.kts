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
    "libs:messaging",
    "libs:flags",
    "libs:testing",
    "libs:records",
    "libs:jurisdiction",
    "libs:pdf",
    "tools:detekt-rules",
    "jurisdictions:bg",
    "services:identity-service",
    "services:notification-service",
    "services:admin-service",
    "services:tax-engine",
    "services:filing-service",
    "services:submission-service",
    "services:audit-service",
    "services:practice-service",
    "services:work-service",
    "services:conversation-service",
    "services:compliance-service",
    "services:billing-service",
    "services:insights-service",
)

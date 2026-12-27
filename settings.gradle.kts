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
    // TX04: the services a firm sells, as data per country; practice-service and work-service read it
    "libs:service-catalogue",
    "libs:jurisdiction",
    "libs:pdf",
    // F02: typed clients generated from the contracts by scripts/contract-clients.mjs
    "libs:contract-clients",
    // C17: server stubs generated from the contracts by scripts/contract-servers.mjs
    "libs:contract-servers",
    "tools:detekt-rules",
    "jurisdictions:bg",
    // CY21: XT, a fictional country for tests only, never on a production class path: see buildSrc ModuleBoundaries
    "jurisdictions:xt",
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
    "services:accounting-service",
)

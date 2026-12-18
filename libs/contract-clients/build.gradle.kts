// F02: typed clients of the service-to-service hops, generated from contracts/openapi and contracts/service-calls.yaml
// by scripts/contract-clients.mjs (committed; `pnpm contracts:check` fails when they drift). See README.md.
plugins {
    id("taxfiller.spring-library")
}

dependencies {
    // The generated RestClient implementations take a RestClient; the DTOs carry Jackson annotations only.
    api("org.springframework:spring-web")
    api("com.fasterxml.jackson.core:jackson-annotations")

    testImplementation("com.fasterxml.jackson.module:jackson-module-kotlin")
    testImplementation("com.fasterxml.jackson.datatype:jackson-datatype-jsr310")
    testImplementation("org.jetbrains.kotlin:kotlin-reflect")
}

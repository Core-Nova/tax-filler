plugins {
    id("taxfiller.spring-service")
}

// billing-service (AX10): the firm invoicing module (invoices with lines and VAT, numbering per firm, credit notes,
// extra work and write-offs) on the record pattern of libs/records. Platform billing is a later module.
dependencies {
    implementation(project(":libs:records"))
    implementation(project(":libs:messaging"))
    implementation(project(":libs:flags"))
    // F02: typed clients of the hops in contracts/service-calls.yaml (practice, identity), generated from the contracts
    implementation(project(":libs:contract-clients"))
    implementation("org.springframework.boot:spring-boot-starter-jdbc")
    implementation("org.flywaydb:flyway-core")
    implementation("org.flywaydb:flyway-database-postgresql")
    runtimeOnly("org.postgresql:postgresql")
}

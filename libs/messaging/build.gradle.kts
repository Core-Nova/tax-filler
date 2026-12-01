plugins {
    id("taxfiller.kotlin-library")
}

dependencies {
    api(libs.jnats)
    api(libs.slf4j.api)
    // DecisionRecorder and DecisionRecord (PV08): the outbox writes access decisions as audit.decision.v1.
    // RevokedGrants (PV11): RevokedGrantCache is what PermissionGuard reads.
    api(project(":libs:security"))
    // Reads the payload of identity.grant.revoked.v1 (RevokedGrantCache); the version Spring Boot also manages.
    implementation(libs.jackson.kotlin)
}

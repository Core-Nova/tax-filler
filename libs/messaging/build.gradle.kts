plugins {
    id("taxfiller.kotlin-library")
}

dependencies {
    api(libs.jnats)
    api(libs.slf4j.api)
    // DecisionRecorder and DecisionRecord (PV08): the outbox writes access decisions as audit.decision.v1.
    api(project(":libs:security"))
}

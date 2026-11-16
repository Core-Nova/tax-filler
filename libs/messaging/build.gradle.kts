plugins {
    id("taxfiller.kotlin-library")
}

dependencies {
    api(libs.jnats)
    api(libs.slf4j.api)
}

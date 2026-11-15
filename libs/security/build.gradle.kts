plugins {
    id("taxfiller.kotlin-library")
    `java-test-fixtures`
}

dependencies {
    api(libs.nimbus.jose)
    testFixturesApi(libs.nimbus.jose)
}

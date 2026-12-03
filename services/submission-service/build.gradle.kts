plugins {
    id("taxfiller.spring-service")
}

dependencies {
    implementation(project(":libs:messaging"))
    testImplementation(testFixtures(project(":libs:messaging")))
    implementation("org.springframework.boot:spring-boot-starter-jdbc")
    implementation("org.flywaydb:flyway-core")
    implementation("org.flywaydb:flyway-database-postgresql")
    // PDF rendering of the form. spring-jcl (Spring Boot) already provides commons-logging.
    implementation("org.apache.pdfbox:pdfbox:3.0.3") {
        exclude(group = "commons-logging")
    }
    runtimeOnly("org.postgresql:postgresql")
}

tasks.withType<Test>().configureEach {
    // Regenerate the visual baseline: .\gradlew.bat :services:submission-service:test -Dbaseline.update=true
    System.getProperty("baseline.update")?.let { systemProperty("baseline.update", it) }
    systemProperty("java.awt.headless", "true")
    // the baseline file is a test input: keep the task from being skipped as up to date when it is regenerated
    inputs.dir("src/test/resources/baseline")
}

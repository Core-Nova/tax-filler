plugins {
    id("taxfiller.spring-library")
}

dependencies {
    api(project(":libs:security"))
    api(platform(org.springframework.boot.gradle.plugin.SpringBootPlugin.BOM_COORDINATES))
    api("org.springframework.boot:spring-boot-starter-web")
    implementation("com.fasterxml.jackson.module:jackson-module-kotlin")
    implementation("org.jetbrains.kotlin:kotlin-reflect")
    // Counters of decision records (PV08); the version comes from the Spring Boot BOM.
    implementation("io.micrometer:micrometer-core")
    // OpenApiDocsConfiguration (AX03) runs only where a service's tests put springdoc on the classpath.
    compileOnly("org.springdoc:springdoc-openapi-starter-common:2.6.0")

    testImplementation("org.springframework.boot:spring-boot-starter-test")
    testImplementation(testFixtures(project(":libs:security")))
}

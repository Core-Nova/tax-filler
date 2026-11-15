// A runnable Spring Boot service.
plugins {
    id("taxfiller.spring-library")
    id("org.springframework.boot")
}

dependencies {
    "implementation"(project(":libs:common"))
    "implementation"(project(":libs:security"))
    "implementation"(project(":libs:web"))
    "implementation"("org.springframework.boot:spring-boot-starter-web")
    "implementation"("org.springframework.boot:spring-boot-starter-actuator")
    "implementation"("org.springframework.boot:spring-boot-starter-validation")
    "implementation"("com.fasterxml.jackson.module:jackson-module-kotlin")
    "implementation"("org.jetbrains.kotlin:kotlin-reflect")
    "testImplementation"("org.springframework.boot:spring-boot-starter-test")
    "testImplementation"(testFixtures(project(":libs:security")))
}

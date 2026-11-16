import taxfiller.registerModuleBoundaryCheck

// A runnable Spring Boot service.
plugins {
    id("taxfiller.spring-library")
    id("org.springframework.boot")
}

// Services may depend on shared libraries (:libs:*), never on each other.
registerModuleBoundaryCheck(
    forbiddenPrefix = ":services:",
    rule = "Services may depend on shared libraries (:libs:*), never on each other. " +
        "Move shared code into a :libs: module, or talk over HTTP/events.",
)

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
    "testImplementation"(project(":libs:testing"))
}

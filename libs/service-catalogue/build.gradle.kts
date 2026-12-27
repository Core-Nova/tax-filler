plugins {
    id("taxfiller.spring-library")
}

// The services an accounting firm sells (TX04; read by practice-service and work-service) and the registrations and
// certificates before the authorities (TX14; read by work-service), as data per country.
dependencies {
    implementation("com.fasterxml.jackson.dataformat:jackson-dataformat-yaml")
    implementation("com.fasterxml.jackson.module:jackson-module-kotlin")
}

// The tests compare the data with the tax-law skills it was written from.
tasks.test {
    val skills =
        mapOf(
            "service-catalogue.skill" to "service-catalogue",
            "registrations.skill" to "registrations-and-local-taxes",
            "document-catalogue.skill" to "document-catalogue",
        )
    skills.forEach { (property, folder) ->
        val skill = rootProject.file("skills/tax-law/bg/$folder/SKILL.md")
        inputs.file(skill).withPathSensitivity(PathSensitivity.RELATIVE)
        systemProperty(property, skill.absolutePath)
    }
}

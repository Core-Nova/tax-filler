plugins {
    id("taxfiller.spring-service")
    id("info.solidsoft.pitest") version "1.15.0"
}

dependencies {
    implementation("com.fasterxml.jackson.dataformat:jackson-dataformat-yaml")
}

// Mutation testing of the rule code (H27). Slow, so it is NOT part of `check`:
//   .\gradlew.bat :services:tax-engine:pitest      (report in build/reports/pitest/index.html)
// Targets the rule packages, the condition evaluator and the form mapping; controllers, config and the
// Spring wiring are left out. Only the plain unit and golden tests run (no Spring context).
pitest {
    pitestVersion.set("1.17.0")
    junit5PluginVersion.set("1.2.1")
    targetClasses.set(
        listOf(
            "bg.taxfiller.engine.rules.*",
            "bg.taxfiller.engine.form.*",
            "bg.taxfiller.engine.Conditions*",
        ),
    )
    excludedClasses.set(listOf("bg.taxfiller.engine.config.*", "bg.taxfiller.engine.controller.*", "*Test*"))
    targetTests.set(
        listOf(
            "bg.taxfiller.engine.rules.*",
            "bg.taxfiller.engine.form.*",
            "bg.taxfiller.engine.InterviewTest",
            "bg.taxfiller.engine.PackVersionsTest",
        ),
    )
    threads.set(4)
    outputFormats.set(listOf("HTML", "XML"))
    timestampedReports.set(false)
    mutationThreshold.set(70) // measured 73% (700 of 961 mutations killed) on 2026-11-17, rounded down to 5
}

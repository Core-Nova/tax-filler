package taxfiller

import org.gradle.api.DefaultTask
import org.gradle.api.GradleException
import org.gradle.api.Project
import org.gradle.api.artifacts.ProjectDependency
import org.gradle.api.provider.ListProperty
import org.gradle.api.tasks.Input
import org.gradle.api.tasks.TaskAction
import org.gradle.kotlin.dsl.register
import org.gradle.kotlin.dsl.withType

/**
 * Fails when the project's own configurations declare a `project(...)` dependency whose path
 * starts with a forbidden prefix. The violations are computed at configuration time and stored as
 * plain strings, so the task stays configuration-cache friendly.
 */
abstract class VerifyModuleBoundaries : DefaultTask() {
    @get:Input
    abstract val rule: org.gradle.api.provider.Property<String>

    @get:Input
    abstract val violations: ListProperty<String>

    @TaskAction
    fun verify() {
        val found = violations.get()
        if (found.isNotEmpty()) {
            throw GradleException(
                buildString {
                    appendLine("Module boundary violation(s):")
                    found.forEach { appendLine("  - $it") }
                    append(rule.get())
                },
            )
        }
    }
}

/**
 * Registers `verifyModuleBoundaries` on this project and wires it into `check`.
 *
 * @param forbiddenPrefix project path prefix this project must not depend on, e.g. ":services:".
 * @param rule the rule text appended to the failure message.
 * @param runtimeOnlyPrefix project path prefix this project may depend on only in [RUNTIME_ONLY_CONFIGURATIONS]
 *   (CY04: a service loads country adapters `:jurisdictions:*` through ServiceLoader and never compiles against them).
 */
fun Project.registerModuleBoundaryCheck(forbiddenPrefix: String, rule: String, runtimeOnlyPrefix: String? = null) {
    val projectPath = path
    val boundaryTask = tasks.register<VerifyModuleBoundaries>("verifyModuleBoundaries") {
        group = "verification"
        description = "Fails if $projectPath depends on a project under $forbiddenPrefix."
        this.rule.set(rule)
    }

    // Dependencies are declared in the build script body, so they are complete after evaluation.
    afterEvaluate {
        val found = configurations.flatMap { configuration ->
            configuration.dependencies
                .withType<ProjectDependency>()
                .map { it.dependencyProject.path to it }
                .filter { (depPath, _) -> depPath.startsWith(forbiddenPrefix) }
                .map { (depPath, _) ->
                    "$projectPath: configuration '${configuration.name}' depends on project '$depPath'"
                }
        } + runtimeOnlyViolations(projectPath, runtimeOnlyPrefix)
        boundaryTask.configure { violations.set(found) }
    }

    tasks.named("check") { dependsOn(boundaryTask) }
}

/** Configurations that put a project on the run-time class path only, never on a compile class path. */
val RUNTIME_ONLY_CONFIGURATIONS = setOf("runtimeOnly", "testRuntimeOnly")

private fun Project.runtimeOnlyViolations(projectPath: String, prefix: String?): List<String> {
    if (prefix == null) return emptyList()
    return configurations.filter { it.name !in RUNTIME_ONLY_CONFIGURATIONS }.flatMap { configuration ->
        configuration.dependencies
            .withType<ProjectDependency>()
            .map { it.dependencyProject.path }
            .filter { it.startsWith(prefix) }
            .map { "$projectPath: configuration '${configuration.name}' compiles against adapter '$it' (use runtimeOnly)" }
    }
}


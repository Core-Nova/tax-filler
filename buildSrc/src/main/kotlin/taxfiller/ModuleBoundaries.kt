package taxfiller

import org.gradle.api.DefaultTask
import org.gradle.api.GradleException
import org.gradle.api.Project
import org.gradle.api.artifacts.ProjectDependency
import org.gradle.api.artifacts.component.ProjectComponentIdentifier
import org.gradle.api.artifacts.result.ResolvedComponentResult
import org.gradle.api.artifacts.result.ResolvedDependencyResult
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
                // A dependency on the project itself (Kover's `kover` configuration adds one) crosses no boundary.
                .filter { (depPath, _) -> depPath != projectPath && depPath.startsWith(forbiddenPrefix) }
                .map { (depPath, _) ->
                    "$projectPath: configuration '${configuration.name}' depends on project '$depPath'"
                }
        } + runtimeOnlyViolations(projectPath, runtimeOnlyPrefix) + testOnlyViolations(projectPath)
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
            .filterNot { isTestConfiguration(configuration.name) && isTestFixtures(it) }
            .map { it.dependencyProject.path }
            .filter { it != projectPath && it.startsWith(prefix) }
            .map { "$projectPath: configuration '${configuration.name}' compiles against adapter '$it' (use runtimeOnly)" }
    }
}

/**
 * `testFixtures(project(...))`: the test fixtures of a module (CY11: the synthetic identities of a country adapter), which
 * a service's tests may compile against; its production code still never does.
 */
private fun isTestFixtures(dependency: ProjectDependency): Boolean =
    dependency.requestedCapabilities.any { it.name.endsWith("-test-fixtures") }


/**
 * Fictional test countries (CY21): `:jurisdictions:<code>` where the code is one of the ISO 3166-1 alpha-2 codes left to
 * users (AA, QM to QZ, XA to XZ, ZZ), which no real country will ever have. Such a module (XT today) is for tests only.
 */
private val TEST_ONLY_PROJECT = Regex(":jurisdictions:(aa|q[m-z]|x[a-z]|zz)")

/** True for a module that only tests may use (a fictional test country). */
fun isTestOnlyProject(path: String): Boolean = TEST_ONLY_PROJECT.matches(path)

/** A test configuration (`testImplementation`, `testRuntimeOnly`, `testFixturesApi`, ...): never part of an artifact. */
private fun isTestConfiguration(name: String): Boolean = name.startsWith("test")

/** A test-only module declared in any configuration that is not a test one (it would reach a jar or an image). */
private fun Project.testOnlyViolations(projectPath: String): List<String> =
    configurations.filterNot { isTestConfiguration(it.name) }.flatMap { configuration ->
        configuration.dependencies
            .withType<ProjectDependency>()
            .map { it.dependencyProject.path }
            .filter { it != projectPath && isTestOnlyProject(it) }
            .map { "$projectPath: configuration '${configuration.name}' uses the test-only module '$it' (use testRuntimeOnly)" }
    }

/**
 * Fails when the resolved runtime class path of the project contains a test-only module ([isTestOnlyProject]), directly
 * or through another project. The project paths are read from the resolution result when the task runs.
 */
abstract class VerifyNoTestOnlyModules : DefaultTask() {
    @get:Input
    abstract val runtimeProjects: ListProperty<String>

    @TaskAction
    fun verify() {
        val found = runtimeProjects.get().filter(::isTestOnlyProject)
        if (found.isNotEmpty()) {
            throw GradleException(
                "The runtime class path contains test-only module(s) $found. Fictional test countries " +
                    "(:jurisdictions:x?) may be used by tests only (testRuntimeOnly), never shipped.",
            )
        }
    }
}

/**
 * Registers `verifyNoTestOnlyModules` (CY21): the service's `runtimeClasspath`, which is what its boot jar and image
 * hold, must not contain a test-only module. Wired into `check` and `bootJar`, so neither a build nor an image passes.
 */
fun Project.registerTestOnlyClasspathCheck() {
    val runtime = configurations.named("runtimeClasspath")
    val task = tasks.register<VerifyNoTestOnlyModules>("verifyNoTestOnlyModules") {
        group = "verification"
        description = "Fails if the runtime class path of ${this@registerTestOnlyClasspathCheck.path} contains a test-only module."
        runtimeProjects.set(runtime.flatMap { c -> c.incoming.resolutionResult.rootComponent.map(::projectPaths) })
    }
    tasks.named("check") { dependsOn(task) }
    tasks.matching { it.name == "bootJar" }.configureEach { dependsOn(task) }
}

/** The project paths among [root] and everything it resolves to, in path order. */
private fun projectPaths(root: ResolvedComponentResult): List<String> {
    val seen = LinkedHashSet<ResolvedComponentResult>()
    val queue = ArrayDeque(listOf(root))
    while (queue.isNotEmpty()) {
        val component = queue.removeFirst()
        if (!seen.add(component)) continue
        component.dependencies.filterIsInstance<ResolvedDependencyResult>().forEach { queue.add(it.selected) }
    }
    return seen.mapNotNull { (it.id as? ProjectComponentIdentifier)?.projectPath }.sorted()
}

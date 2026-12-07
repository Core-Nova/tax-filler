package bg.taxfiller.security.authz

import io.kotest.matchers.collections.shouldContainAll
import io.kotest.matchers.ints.shouldBeGreaterThanOrEqual
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.DynamicTest
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.TestFactory

/** Runs contracts/permissions/vectors.yaml, the file the TypeScript and Python deciders run too (PV05). */
class PolicyVectorsTest {
    private val decider: PolicyDecider = CataloguePolicyDecider()
    private val vectors = PolicyVectors.load()

    @TestFactory
    fun `every vector gets its expected decision`(): List<DynamicTest> =
        vectors.map { vector ->
            DynamicTest.dynamicTest(vector.name) {
                decider.decide(vector.subject, vector.permission, vector.resource, vector.context) shouldBe vector.expected
            }
        }

    @Test
    fun `vector names are unique and there are enough of them`() {
        vectors.size shouldBeGreaterThanOrEqual 40
        vectors.map { it.name }.toSet().size shouldBe vectors.size
    }

    @Test
    fun `the vectors cover every deny reason and every relationship`() {
        vectors.mapNotNull { (it.expected as? Decision.Deny)?.reason }.toSet() shouldBe
            DenyReason.entries.filterNot { it.workflow }.toSet()
        vectors.mapNotNull { (it.expected as? Decision.Allow)?.relationship }.toSet() shouldBe
            RelationshipKind.entries.toSet()
    }

    @Test
    fun `the vectors try every firm role`() {
        val bundles =
            vectors.mapNotNull {
                (it.expected as? Decision.Allow)
                    ?.takeIf { a ->
                        a.relationship == RelationshipKind.MEMBER
                    }?.bundle
            }
        bundles.toSet() shouldBe FirmRole.entries.map { it.key }.toSet()
    }

    @Test
    fun `the vectors try every in-person permission with an actor`() {
        val withActor =
            vectors
                .filter { (it.subject as? Subject.Person)?.actor != null }
                .filter { it.expected == Decision.Deny(DenyReason.OWNER_IN_PERSON_REQUIRED) }
                .map { it.permission }
        withActor shouldContainAll Permission.entries.filter { it.inPerson }
    }

    @Test
    fun `the vectors include a second-approver allow, locked cases and every service set`() {
        vectors.any { (it.expected as? Decision.Allow)?.needsSecondApprover == true } shouldBe true
        vectors.any { it.resource.locked && it.expected == Decision.Deny(DenyReason.CASE_LOCKED) } shouldBe true
        val services = vectors.mapNotNull { (it.subject as? Subject.Service)?.name }.toSet()
        services shouldContainAll ServiceSets.ALL.map { it.service }
    }
}

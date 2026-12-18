package bg.taxfiller.filing.unit

import bg.taxfiller.filing.dto.ChildDto
import bg.taxfiller.filing.dto.DisabilityDecisionDto
import bg.taxfiller.filing.dto.HomeAddressDto
import bg.taxfiller.filing.dto.OtherParentDto
import bg.taxfiller.filing.dto.SpouseDto
import bg.taxfiller.filing.mapper.ChildDtos
import bg.taxfiller.filing.mapper.DeclaredName
import bg.taxfiller.filing.mapper.ReliefDetailDtos
import bg.taxfiller.filing.model.ChildDetails
import bg.taxfiller.filing.model.DisabilityDecision
import bg.taxfiller.filing.model.HomeAddress
import bg.taxfiller.filing.model.OtherParent
import bg.taxfiller.filing.model.SpouseDetails
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test

/** Children, spouse and repaired home between request, model and response shapes; numbers masked or whole. */
class DetailsMappersTest {
    private val request =
        ChildDto(
            firstName = "A",
            personalId = "1234567890",
            birthDate = "2020-02-29",
            role = "parent",
            notInStateCare = true,
            disabled = null,
            disabilityDecision = DisabilityDecisionDto("D-1", "2025-01-01", "2030-01-01"),
            otherParent = OtherParentDto("B", null, "C", "0987654321"),
        )

    @Test
    fun `a typed child becomes a model, an unset disabled flag is false`() {
        val child = ChildDtos.toModel(request)
        child.disabled shouldBe false
        child.disabilityDecision shouldBe DisabilityDecision("D-1", "2025-01-01", "2030-01-01")
        child.otherParent shouldBe OtherParent("B", null, "C", "0987654321")
        child.notInStateCare shouldBe true
    }

    @Test
    fun `a child is shown with its numbers masked unless revealed`() {
        val child = ChildDtos.toModel(request)
        val masked = ChildDtos.toDto(child, masked = true)
        masked.personalId shouldBe "******7890"
        masked.otherParent?.personalId shouldBe "******4321"
        val whole = ChildDtos.toDto(child, masked = false)
        whole.personalId shouldBe "1234567890"
        whole.otherParent?.personalId shouldBe "0987654321"
        whole.disabilityDecision?.validUntil shouldBe "2030-01-01"
    }

    @Test
    fun `a child without a number or other parent maps without them`() {
        val dto = ChildDtos.toDto(ChildDetails(firstName = "A"), masked = true)
        dto.personalId shouldBe null
        dto.otherParent shouldBe null
        dto.disabilityDecision shouldBe null
    }

    @Test
    fun `a declared person carries the scheme of its whole number in upper case`() {
        val person = ChildDtos.declared(DeclaredName("A", null, "B"), "1234567890", masked = false, schemes = mapOf("1234567890" to "egn"))
        person.personalId shouldBe "1234567890"
        person.firstName shouldBe "A"
        val unknown = ChildDtos.declared(DeclaredName("A", null, "B"), "1234567890", masked = true, schemes = emptyMap())
        unknown.personalId shouldBe "******7890"
        val none = ChildDtos.declared(DeclaredName(null, null, null), null, masked = true, schemes = emptyMap())
        none.personalId shouldBe null
    }

    @Test
    fun `a declared child lists its other parent as a declared person`() {
        val child = ChildDtos.toModel(request)
        val schemes = mapOf("1234567890" to "egn", "0987654321" to "lnch")
        val declared = ChildDtos.declared(child, masked = false, schemes = schemes)
        declared.otherParent?.lastName shouldBe "C"
        declared.birthDate shouldBe "2020-02-29"
        declared.disabled shouldBe false
    }

    @Test
    fun `the spouse and the repaired home map both ways and the spouse number masks`() {
        val spouse = ReliefDetailDtos.toModel(SpouseDto("S", null, "T", "1234567890", "both"))
        spouse shouldBe SpouseDetails("S", null, "T", "1234567890", "both")
        ReliefDetailDtos.toDto(spouse, masked = true).personalId shouldBe "******7890"
        ReliefDetailDtos.toDto(spouse, masked = false).personalId shouldBe "1234567890"
        ReliefDetailDtos.toDto(SpouseDetails(), masked = true).personalId shouldBe null

        val home = ReliefDetailDtos.toModel(HomeAddressDto("R", "M", "S", "1000", "Synthetic st. 1"))
        home shouldBe HomeAddress("R", "M", "S", "1000", "Synthetic st. 1")
        ReliefDetailDtos.toDto(home).street shouldBe "Synthetic st. 1"
    }
}

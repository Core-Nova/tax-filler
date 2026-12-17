package bg.taxfiller.security

import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import java.util.UUID

class FirmClaimsTest {
    private val workspace = UUID.fromString("6b0f7a52-3c1d-4e8a-9f20-1d2c3b4a5e6f")

    private fun principal(
        ws: String?,
        wsRoles: Set<String> = emptySet(),
    ) = Principal("person-1", null, emptySet(), emptySet(), emptySet(), null, null, ws = ws, wsRoles = wsRoles)

    @Test
    fun `ws is a firm only when ws_roles is present`() {
        FirmClaims.firmOrNull(principal(workspace.toString(), setOf("partner"))) shouldBe workspace
        FirmClaims.firmClaim(principal(workspace.toString(), setOf("partner"))) shouldBe workspace.toString()
    }

    @Test
    fun `a ws without ws_roles is a solo workspace and behaves like no ws`() {
        FirmClaims.firmOrNull(principal(workspace.toString())) shouldBe null
        FirmClaims.firmClaim(principal(workspace.toString())) shouldBe null
        FirmClaims.firmOrNull(principal(null)) shouldBe null
        FirmClaims.firmOrNull(principal("not-a-uuid", setOf("partner"))) shouldBe null
    }
}

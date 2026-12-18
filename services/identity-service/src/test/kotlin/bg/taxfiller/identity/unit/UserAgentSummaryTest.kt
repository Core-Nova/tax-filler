package bg.taxfiller.identity.unit

import bg.taxfiller.identity.model.UserAgentSummary
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test

/** TP04b: the coarse device label of a sign-in; the raw header is never kept. Synthetic headers only. */
class UserAgentSummaryTest {
    private fun label(ua: String?) = UserAgentSummary.summarize(ua)

    @Test
    fun `a missing or blank header has no label`() {
        label(null) shouldBe null
        label("") shouldBe null
        label("   ") shouldBe null
    }

    @Test
    fun `Edge and Opera win over the Chrome they also announce`() {
        label("Mozilla/5.0 (Windows NT 10.0) Chrome/120.0 Safari/537.36 Edg/120.0") shouldBe "Edge on Windows"
        label("Mozilla/5.0 (X11; Linux x86_64) Chrome/120.0 Safari/537.36 OPR/105.0") shouldBe "Opera on Linux"
    }

    @Test
    fun `Chrome wins over the Safari it announces`() {
        label("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15) Chrome/120.0 Safari/537.36") shouldBe "Chrome on macOS"
        label("Mozilla/5.0 (iPhone; CPU iPhone OS 17 like Mac OS X) CriOS/120.0 Mobile Safari/604.1") shouldBe "Chrome on iOS"
    }

    @Test
    fun `Firefox and Safari are told apart`() {
        label("Mozilla/5.0 (X11; Linux x86_64; rv:120.0) Gecko/20100101 Firefox/120.0") shouldBe "Firefox on Linux"
        label("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15) AppleWebKit/605.1 Version/17.0 Safari/605.1") shouldBe "Safari on macOS"
    }

    @Test
    fun `Android is not read as Linux and an iPad is iOS`() {
        label("Mozilla/5.0 (Linux; Android 14) Chrome/120.0 Mobile Safari/537.36") shouldBe "Chrome on Android"
        label("Mozilla/5.0 (iPad; CPU OS 17 like Mac OS X) Safari/604.1") shouldBe "Safari on iOS"
    }

    @Test
    fun `only a browser, only a system or neither`() {
        label("Firefox/120.0") shouldBe "Firefox"
        label("Something (Windows)") shouldBe "Windows"
        label("curl-like client") shouldBe "Other device"
    }

    @Test
    fun `only the first 512 characters are read`() {
        label("x".repeat(512) + "Firefox/120.0 Windows") shouldBe "Other device"
    }
}

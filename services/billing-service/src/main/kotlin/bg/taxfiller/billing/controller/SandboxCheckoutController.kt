package bg.taxfiller.billing.controller

import bg.taxfiller.billing.service.SandboxCheckoutPages
import bg.taxfiller.security.authz.NoPermission
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty
import org.springframework.http.HttpHeaders
import org.springframework.http.HttpStatus
import org.springframework.http.MediaType
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RestController
import org.springframework.web.util.HtmlUtils
import org.springframework.web.util.UriComponentsBuilder
import java.util.UUID

/**
 * The sandbox provider's hosted checkout page (`/v1/sandbox/checkout/{id}`, V31), served only in development and
 * browser tests (`taxfiller.billing.payments.sandbox-pages=true` with the sandbox provider). The gateway never routes it.
 * "Pay (test)" delivers the sandbox's signed notice and sends the payer back to the checkout's return address with
 * `payment=paid`; "Cancel" sends them back with `payment=cancelled`. No card data is asked for.
 */
@RestController
@RequestMapping("/sandbox/checkout")
@ConditionalOnProperty(prefix = "taxfiller.billing.payments", name = ["sandbox-pages"], havingValue = "true")
class SandboxCheckoutController(
    private val pages: SandboxCheckoutPages,
) {
    @GetMapping("/{id}", produces = [MediaType.TEXT_HTML_VALUE])
    @NoPermission("the sandbox provider's own test page (development only); the checkout id is the only key, no money moves")
    fun page(
        @PathVariable id: UUID,
    ): ResponseEntity<String> {
        val asked = pages.checkout(id)
        val amount = HtmlUtils.htmlEscape("${asked.amount.toPlainString()} ${asked.currency}")
        val reference = HtmlUtils.htmlEscape(asked.reference)
        val html =
            """
            <!DOCTYPE html>
            <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
            <title>Sandbox checkout (test mode)</title></head>
            <body style="font-family: sans-serif; max-width: 28rem; margin: 2rem auto; padding: 0 1rem">
            <h1>Sandbox checkout</h1>
            <p data-testid="sandbox-test-mode">Test mode: no money moves and no card is asked for.</p>
            <p>For <span data-testid="sandbox-reference">$reference</span>:
              <strong data-testid="sandbox-amount">$amount</strong></p>
            <form method="post" action="$id/pay"><button type="submit" data-testid="sandbox-pay">Pay (test)</button></form>
            <form method="post" action="$id/cancel"><button type="submit" data-testid="sandbox-cancel">Cancel</button></form>
            </body></html>
            """.trimIndent()
        return ResponseEntity.ok().contentType(MediaType.TEXT_HTML).body(html)
    }

    @PostMapping("/{id}/pay")
    @NoPermission("the sandbox provider's own test page (development only); the checkout id is the only key, no money moves")
    fun pay(
        @PathVariable id: UUID,
    ): ResponseEntity<Void> = back(pages.pay(id), "paid")

    @PostMapping("/{id}/cancel")
    @NoPermission("the sandbox provider's own test page (development only); nothing is recorded")
    fun cancel(
        @PathVariable id: UUID,
    ): ResponseEntity<Void> = back(pages.checkout(id).returnUrl, "cancelled")

    /** 303 to [returnUrl] with `payment=<outcome>`; 204 when the checkout names no return address. */
    private fun back(
        returnUrl: String?,
        outcome: String,
    ): ResponseEntity<Void> {
        if (returnUrl == null) return ResponseEntity.noContent().build()
        val target =
            UriComponentsBuilder
                .fromUriString(returnUrl)
                .queryParam("payment", outcome)
                .build()
                .toUriString()
        return ResponseEntity.status(HttpStatus.SEE_OTHER).header(HttpHeaders.LOCATION, target).build()
    }
}

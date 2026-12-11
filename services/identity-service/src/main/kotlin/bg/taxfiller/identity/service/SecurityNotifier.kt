package bg.taxfiller.identity.service

import java.time.Instant
import java.util.UUID

/**
 * Account-security notices by e-mail (U06, U07). A notice carries the day it happened and a link to the security page,
 * never a name, device, address or code. These cannot be switched off.
 */
interface SecurityNotifier {
    fun passwordChanged(
        userId: UUID,
        email: String,
        at: Instant,
    )

    fun newSignIn(
        userId: UUID,
        email: String,
        at: Instant,
    )

    /** The second factor was switched on or its recovery codes were replaced. */
    fun twoFactorChanged(
        userId: UUID,
        email: String,
        at: Instant,
    )
}

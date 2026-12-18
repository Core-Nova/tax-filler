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

    /** Sign-in with an outside account (Google) was linked ([linked] true) or unlinked (GS07). */
    fun signInMethodChanged(
        userId: UUID,
        email: String,
        at: Instant,
        linked: Boolean,
    )

    /** The account's e-mail was changed (G17a); [oldEmail] is the address it had, where this notice goes. */
    fun emailChanged(
        userId: UUID,
        oldEmail: String,
        at: Instant,
    )
}

/**
 * Asks for the confirmation e-mail of an e-mail change (G17a, template `email_change_confirm`) to the NEW address: [link]
 * confirms it, [lastDay] is the last day it works.
 */
interface EmailChangeNotifier {
    fun requestConfirmation(
        userId: UUID,
        newEmail: String,
        link: String,
        lastDay: java.time.LocalDate,
    )
}

package bg.taxfiller.admin.service

/** The flag behind help articles and the support inbox (OP08), read through the shared flag client. */
fun interface SupportFlags {
    /** `support.help_center`: off, every help and support route answers 404. */
    fun helpCenterOn(): Boolean

    companion object {
        const val HELP_CENTER = "support.help_center"
    }
}

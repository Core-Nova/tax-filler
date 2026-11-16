package bg.taxfiller.filing.model

/** How personal numbers are shown when they are not revealed. */
object Masking {
    private const val VISIBLE = 4

    /** `******1234`: every digit but the last four hidden. */
    fun egn(egn: String): String = "*".repeat((egn.length - VISIBLE).coerceAtLeast(0)) + egn.takeLast(VISIBLE)

    /** True when [text] is exactly what [egn] looks like masked: a client that echoes the mask back means "keep the stored one". */
    fun isMaskOf(
        text: String,
        egn: String,
    ): Boolean = text.trim() == egn(egn)
}

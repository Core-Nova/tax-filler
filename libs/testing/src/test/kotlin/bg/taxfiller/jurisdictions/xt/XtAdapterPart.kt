package bg.taxfiller.jurisdictions.xt

/** Stands for a class of a country adapter (fictional country XT) in the boundary rule's test. */
class XtAdapterPart {
    fun rate(): Int = RATE

    /** A helper of the adapter that uses the adapter's own class (allowed). */
    class Helper {
        fun twice(part: XtAdapterPart): Int = part.rate() * 2
    }

    private companion object {
        const val RATE = 10
    }
}

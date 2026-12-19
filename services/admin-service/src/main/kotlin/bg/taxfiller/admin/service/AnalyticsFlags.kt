package bg.taxfiller.admin.service

/** The flag behind the Usage screen's product analytics (OP03), read through the shared flag client. */
fun interface AnalyticsFlags {
    /** `ops.product_analytics`: off, admin-service never calls Umami and the screen says the source is off. */
    fun productAnalyticsOn(): Boolean

    companion object {
        const val PRODUCT_ANALYTICS = "ops.product_analytics"
    }
}

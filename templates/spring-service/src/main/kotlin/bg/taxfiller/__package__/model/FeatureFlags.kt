package bg.taxfiller.__package__.model

/** The flags this service reads, through the shared flag client (libs/flags); the implementation is wired in config. */
interface FeatureFlags {
    /** The boolean flag [key] for the person [subject] (the targeting key). */
    fun enabled(
        key: String,
        subject: String,
    ): Boolean

    companion object {
        /** `GET /__short__/me/notes/count`: off answers 404 as if the endpoint did not exist. Listed in flags/registry.yaml. */
        const val NOTE_COUNT = "__snake__.note_count"
    }
}

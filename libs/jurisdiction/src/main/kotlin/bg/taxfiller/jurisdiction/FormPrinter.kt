package bg.taxfiller.jurisdiction

import java.time.Instant

/**
 * The personal details a printout may need beyond the stored computation, by the read of filing-service that gives them.
 * They are read at print time with the caller's own token and never stored with the preparation (they may change, and a
 * delegate may see them masked).
 */
object DetailSources {
    /** The case's details (filing-service `GET /v1/cases/{id}/details`, whole personal numbers for the owner in person). */
    const val CASE_DETAILS = "case_details"

    /** The children of the case's details as the declarations of children reliefs need them (`.../details/children`). */
    const val CHILDREN = "children"
}

/**
 * A prepared return to print. [snapshot] is the immutable snapshot the preparation stored (the computation under
 * `computation`, plus flags such as `corrective`), as a JSON tree of maps, lists, strings, numbers and booleans; money
 * is a decimal string. [details] holds, by [DetailSources] name, the JSON answers read at print time; a source that was
 * not needed or not available is absent, and the printer leaves its lines blank. [documentId], [snapshotSha256] and
 * [createdAt] make the PDF deterministic (no clock); [creator] names the producing service in the PDF's information.
 */
data class PrintRequest(
    val jurisdiction: JurisdictionKey,
    val documentId: String,
    val caseVersion: Int,
    val packVersion: String,
    val currency: String,
    val createdAt: Instant,
    val snapshotSha256: String,
    val snapshot: Map<String, Any?>,
    val details: Map<String, Map<String, Any?>> = emptyMap(),
    val creator: String = "taxfiller",
)

/** A printed return: the PDF and the file name to offer for it (from the pack's messages). */
class PrintedForm(
    val bytes: ByteArray,
    val fileName: String,
)

/** The snapshot could not be printed (a malformed snapshot, texts missing from the pack, or a PDF failure). */
class FormPrintException(
    cause: Throwable,
) : RuntimeException("the return could not be printed", cause)

/**
 * Prints a prepared return as a PDF in the official form's layout (a drawn form such as Bulgaria's form 2001, or an
 * official fillable PDF filled field by field). It lays out what the computation says and never calculates or changes a
 * value. The texts of the document (title, footer, file name) come from the pack's messages, not from code.
 */
interface FormPrinter {
    /** The [DetailSources] the printout of [snapshot] needs (none when the return asks for no personal data beyond it). */
    fun detailSources(snapshot: Map<String, Any?>): Set<String>

    /**
     * The PDF of [request]. [pack] gives the texts; it is the pack of the request's jurisdiction. Deterministic: the same
     * request and pack give the same bytes. Throws [FormPrintException] when the return cannot be printed.
     */
    fun print(
        pack: JurisdictionPack,
        request: PrintRequest,
    ): PrintedForm
}

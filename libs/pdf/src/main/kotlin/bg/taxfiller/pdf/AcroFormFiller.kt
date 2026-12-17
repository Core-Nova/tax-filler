package bg.taxfiller.pdf

import org.apache.pdfbox.Loader
import org.apache.pdfbox.pdmodel.PDDocument
import org.apache.pdfbox.pdmodel.PDResources
import org.apache.pdfbox.pdmodel.font.PDType0Font
import org.apache.pdfbox.pdmodel.interactive.form.PDAcroForm
import org.apache.pdfbox.pdmodel.interactive.form.PDCheckBox
import org.apache.pdfbox.pdmodel.interactive.form.PDField
import org.apache.pdfbox.pdmodel.interactive.form.PDTextField
import java.io.ByteArrayOutputStream
import java.io.IOException

/** A fillable form could not be filled: no form in the file, a field it does not have, or a value a field cannot take. */
class AcroFormException(
    message: String,
    cause: Throwable? = null,
) : RuntimeException(message, cause)

/**
 * Fills an official fillable PDF (an AcroForm, as many US and German forms are) by field name: text fields get the
 * text, check boxes are ticked by `true` / `false` (or the name of their "on" state). The mapping from a computation to
 * field names lives in the country's pack (`formfields.yaml`), not here.
 *
 * Text is drawn with [font] (TrueType bytes, embedded whole so a reader can still edit the field; default: the bundled
 * DejaVu Sans, which has Cyrillic). With [flatten] the fields become plain page content and the form can no longer be
 * edited. Never logs values.
 */
class AcroFormFiller(
    private val font: ByteArray = BundledFonts.regular(),
    private val fontSize: Float = DEFAULT_SIZE,
) {
    /** The names of every field of [template], in the form's order (to write and check a field mapping). */
    fun fieldNames(template: ByteArray): List<String> =
        load(template).use { doc ->
            form(doc)
                .fieldIterator
                .asSequence()
                .map { it.fullyQualifiedName }
                .toList()
        }

    /**
     * [template] with [values] filled in. Every key must name a field of the form ([AcroFormException] otherwise, naming
     * the fields, never the values); fields not in [values] stay as they are.
     */
    fun fill(
        template: ByteArray,
        values: Map<String, String>,
        flatten: Boolean = false,
    ): ByteArray =
        try {
            load(template).use { doc ->
                val form = form(doc)
                val unknown = values.keys.filter { form.getField(it) == null }.sorted()
                if (unknown.isNotEmpty()) throw AcroFormException("the form has no field $unknown")
                val appearance = appearance(doc, form)
                values.forEach { (name, value) -> set(form.getField(name), value, appearance) }
                if (flatten) form.flatten() else form.needAppearances = false
                ByteArrayOutputStream().also { doc.save(it) }.toByteArray()
            }
        } catch (e: IOException) {
            throw AcroFormException("the form could not be filled", e)
        } catch (e: IllegalArgumentException) {
            throw AcroFormException("a value does not fit its field", e)
        }

    private fun load(bytes: ByteArray): PDDocument =
        try {
            Loader.loadPDF(bytes)
        } catch (e: IOException) {
            throw AcroFormException("not a PDF", e)
        }

    private fun form(doc: PDDocument): PDAcroForm = doc.documentCatalog.acroForm ?: throw AcroFormException("the PDF has no fillable form")

    /** Embeds [font] in the form's resources and returns the default appearance string that uses it. */
    private fun appearance(
        doc: PDDocument,
        form: PDAcroForm,
    ): String {
        val embedded = font.inputStream().use { PDType0Font.load(doc, it, false) }
        val resources = form.defaultResources ?: PDResources().also { form.defaultResources = it }
        val name = resources.add(embedded)
        return "/${name.name} $fontSize Tf 0 g"
    }

    private fun set(
        field: PDField,
        value: String,
        appearance: String,
    ) {
        when (field) {
            is PDTextField -> {
                field.defaultAppearance = appearance
                field.value = value
            }
            is PDCheckBox -> tick(field, value)
            else -> field.setValue(value)
        }
    }

    private fun tick(
        box: PDCheckBox,
        value: String,
    ) {
        when (value.lowercase()) {
            "true", "yes", "on" -> box.check()
            "false", "no", "off", "" -> box.unCheck()
            else -> {
                if (value !in box.onValues) throw AcroFormException("check box ${box.fullyQualifiedName} has no state of that name")
                box.value = value
            }
        }
    }

    private companion object {
        const val DEFAULT_SIZE = 10f
    }
}

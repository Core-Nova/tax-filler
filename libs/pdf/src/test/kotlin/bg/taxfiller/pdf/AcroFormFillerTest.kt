package bg.taxfiller.pdf

import io.kotest.assertions.throwables.shouldThrow
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldContain
import io.kotest.matchers.string.shouldNotContain
import org.apache.pdfbox.Loader
import org.apache.pdfbox.cos.COSDictionary
import org.apache.pdfbox.cos.COSName
import org.apache.pdfbox.pdmodel.PDDocument
import org.apache.pdfbox.pdmodel.PDPage
import org.apache.pdfbox.pdmodel.PDResources
import org.apache.pdfbox.pdmodel.common.PDRectangle
import org.apache.pdfbox.pdmodel.font.PDType1Font
import org.apache.pdfbox.pdmodel.font.Standard14Fonts
import org.apache.pdfbox.pdmodel.interactive.annotation.PDAppearanceDictionary
import org.apache.pdfbox.pdmodel.interactive.annotation.PDAppearanceStream
import org.apache.pdfbox.pdmodel.interactive.form.PDAcroForm
import org.apache.pdfbox.pdmodel.interactive.form.PDCheckBox
import org.apache.pdfbox.pdmodel.interactive.form.PDTextField
import org.apache.pdfbox.text.PDFTextStripper
import org.junit.jupiter.api.Test
import java.io.ByteArrayOutputStream

/** A tiny synthetic fillable form, made here: two text fields and a check box. No official form, no personal data. */
class AcroFormFillerTest {
    private val filler = AcroFormFiller()

    private fun template(): ByteArray =
        PDDocument().use { doc ->
            val page = PDPage(PDRectangle.A4)
            doc.addPage(page)
            val form = PDAcroForm(doc)
            doc.documentCatalog.acroForm = form
            val resources = PDResources()
            resources.put(COSName.getPDFName("Helv"), PDType1Font(Standard14Fonts.FontName.HELVETICA))
            form.defaultResources = resources
            form.defaultAppearance = "/Helv 10 Tf 0 g"
            textField(form, page, "name", 700f)
            textField(form, page, "total", 660f)
            checkBox(doc, form, page, "resident", 620f)
            ByteArrayOutputStream().also { doc.save(it) }.toByteArray()
        }

    private fun textField(
        form: PDAcroForm,
        page: PDPage,
        name: String,
        y: Float,
    ) {
        val field = PDTextField(form)
        field.partialName = name
        field.defaultAppearance = "/Helv 10 Tf 0 g"
        form.fields.add(field)
        val widget = field.widgets.first()
        widget.rectangle = PDRectangle(50f, y, 300f, 20f)
        widget.page = page
        page.annotations.add(widget)
    }

    private fun checkBox(
        doc: PDDocument,
        form: PDAcroForm,
        page: PDPage,
        name: String,
        y: Float,
    ) {
        val box = PDCheckBox(form)
        box.partialName = name
        form.fields.add(box)
        val widget = box.widgets.first()
        widget.rectangle = PDRectangle(50f, y, 12f, 12f)
        widget.page = page
        val on = PDAppearanceStream(doc).apply { bBox = PDRectangle(12f, 12f) }
        val off = PDAppearanceStream(doc).apply { bBox = PDRectangle(12f, 12f) }
        val normal = COSDictionary()
        normal.setItem(COSName.getPDFName("Yes"), on)
        normal.setItem(COSName.Off, off)
        widget.appearance = PDAppearanceDictionary().apply { cosObject.setItem(COSName.N, normal) }
        widget.setAppearanceState("Off")
        page.annotations.add(widget)
    }

    @Test
    fun `lists the fields of a form in its order`() {
        filler.fieldNames(template()) shouldBe listOf("name", "total", "resident")
    }

    @Test
    fun `fills text fields, Cyrillic included, and ticks a check box`() {
        val filled = filler.fill(template(), mapOf("name" to "Тест Примеров", "total" to "1 234,50 €", "resident" to "true"))
        Loader.loadPDF(filled).use { doc ->
            val form = doc.documentCatalog.acroForm
            form.getField("name").valueAsString shouldBe "Тест Примеров"
            form.getField("total").valueAsString shouldBe "1 234,50 €"
            (form.getField("resident") as PDCheckBox).isChecked shouldBe true
        }
        val off = filler.fill(filled, mapOf("resident" to "false"))
        Loader.loadPDF(off).use { (it.documentCatalog.acroForm.getField("resident") as PDCheckBox).isChecked shouldBe false }
    }

    @Test
    fun `a flattened form has the values as page text and no fields left`() {
        val flat = filler.fill(template(), mapOf("name" to "Тест Примеров", "total" to "42,00 €"), flatten = true)
        Loader.loadPDF(flat).use { doc ->
            (doc.documentCatalog.acroForm?.fields ?: emptyList()).size shouldBe 0
            val text = PDFTextStripper().getText(doc)
            text shouldContain "Тест Примеров"
            text shouldContain "42,00 €"
        }
    }

    @Test
    fun `an unknown field is refused by name, without the values, and a file without a form or not a PDF is refused`() {
        val e = shouldThrow<AcroFormException> { filler.fill(template(), mapOf("nmae" to "secret value", "name" to "x")) }
        e.message shouldContain "nmae"
        e.message!! shouldNotContain "secret value"
        val plain = PDDocument().use { d -> d.addPage(PDPage()).let { ByteArrayOutputStream().also { d.save(it) }.toByteArray() } }
        shouldThrow<AcroFormException> { filler.fill(plain, mapOf("name" to "x")) }.message shouldBe "the PDF has no fillable form"
        shouldThrow<AcroFormException> { filler.fieldNames("not a pdf".toByteArray()) }
        shouldThrow<AcroFormException> { filler.fill(template(), mapOf("resident" to "maybe")) }
    }
}

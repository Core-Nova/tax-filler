package bg.taxfiller.submission

import bg.taxfiller.submission.render.PdfBoxFormRenderer
import com.fasterxml.jackson.databind.node.ObjectNode
import io.kotest.matchers.doubles.shouldBeGreaterThan
import io.kotest.matchers.doubles.shouldBeLessThanOrEqual
import io.kotest.matchers.shouldBe
import org.apache.pdfbox.Loader
import org.apache.pdfbox.rendering.ImageType
import org.apache.pdfbox.rendering.PDFRenderer
import org.junit.jupiter.api.Test
import java.awt.image.BufferedImage
import java.io.ByteArrayInputStream
import java.nio.file.Files
import java.nio.file.Path
import javax.imageio.ImageIO
import kotlin.math.abs

/**
 * Page 1 of a fixed synthetic return is rendered to a PNG and compared with a committed baseline.
 * Regenerate the baseline after an intended layout change:
 * `.\gradlew.bat :services:submission-service:test --tests "*VisualBaselineTest*" -Dbaseline.update=true`
 * and review the PNG in the diff before committing it.
 */
class VisualBaselineTest {
    private val renderer =
        PdfBoxFormRenderer(
            regularFont = resource("/fonts/DejaVuSans.ttf"),
            boldFont = resource("/fonts/DejaVuSans-Bold.ttf"),
        )

    private fun resource(path: String): ByteArray = javaClass.getResourceAsStream(path)!!.use { it.readAllBytes() }

    private fun page1(preparation: bg.taxfiller.submission.model.Preparation): BufferedImage =
        Loader.loadPDF(renderer.render(preparation)).use { PDFRenderer(it).renderImageWithDPI(0, DPI, ImageType.RGB) }

    /** The share of pixels that differ by more than [CHANNEL_TOLERANCE] in any colour channel. */
    private fun difference(
        a: BufferedImage,
        b: BufferedImage,
    ): Double {
        if (a.width != b.width || a.height != b.height) return 1.0
        var differing = 0L
        for (y in 0 until a.height) {
            for (x in 0 until a.width) {
                if (differs(a.getRGB(x, y), b.getRGB(x, y))) differing++
            }
        }
        return differing.toDouble() / (a.width.toLong() * a.height)
    }

    private fun differs(
        p: Int,
        q: Int,
    ): Boolean = (0..2).any { shift -> abs(((p shr (shift * 8)) and 0xff) - ((q shr (shift * 8)) and 0xff)) > CHANNEL_TOLERANCE }

    private fun synthetic() = SampleData.preparation(SampleData.computation(extraRows = 12, verify = """["rate.final.interest"]"""))

    @Test
    fun `page 1 matches the committed baseline within a small pixel tolerance`() {
        val image = page1(synthetic())
        // read from the source folder (the test working directory is the module), so a regenerated file is used at once
        val target = Path.of("src/test/resources/baseline/$BASELINE")
        if (System.getProperty("baseline.update") == "true") {
            Files.createDirectories(target.parent)
            ImageIO.write(image, "png", target.toFile())
        }
        check(Files.exists(target)) { "No baseline. Create it with -Dbaseline.update=true (see the class comment)." }
        val baseline = ImageIO.read(ByteArrayInputStream(Files.readAllBytes(target)))

        image.width shouldBe baseline.width
        image.height shouldBe baseline.height
        difference(image, baseline) shouldBeLessThanOrEqual MAX_DIFFERING_SHARE
    }

    @Test
    fun `the comparison notices a changed layout or value`() {
        val baseline = page1(synthetic())
        val computation = SampleData.computation(extraRows = 12, verify = """["rate.final.interest"]""")
        for (row in computation["formRows"]) (row as ObjectNode).put("value", "99999.99")
        difference(page1(SampleData.preparation(computation)), baseline) shouldBeGreaterThan MAX_DIFFERING_SHARE
        difference(page1(synthetic()), baseline) shouldBe 0.0
    }

    private companion object {
        const val BASELINE = "form-2001-page-1.png"
        const val DPI = 80f
        const val CHANNEL_TOLERANCE = 64
        const val MAX_DIFFERING_SHARE = 0.0005
    }
}

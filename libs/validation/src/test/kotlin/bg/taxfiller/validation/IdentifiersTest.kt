package bg.taxfiller.validation

import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import java.time.LocalDate

class IdentifiersTest {
    @Test
    fun `egn accepts hand-checked numbers`() {
        // 8001010008: weights give 30, 30 mod 11 = 8
        Egn.isValid("8001010008") shouldBe true
        // 7501020018: weights give 63, 63 mod 11 = 8
        Egn.isValid("7501020018") shouldBe true
    }

    @Test
    fun `egn rejects a wrong check digit, wrong length, letters and impossible dates`() {
        Egn.isValid("8001010009") shouldBe false
        Egn.isValid("800101000") shouldBe false
        Egn.isValid("80010100O8") shouldBe false
        Egn.isValid("8013010000") shouldBe false // month 13
        Egn.isValid("8002300000") shouldBe false // 30 February
    }

    @Test
    fun `egn decodes the century from the month`() {
        Egn.birthDate("8001010008") shouldBe LocalDate.of(1980, 1, 1)
        Egn.birthDate("0541010000") shouldBe LocalDate.of(2005, 1, 1)
        Egn.birthDate("9921010000") shouldBe LocalDate.of(1899, 1, 1)
    }

    @Test
    fun `egn single digit changes are always detected`() {
        val valid = "8001010008"
        for (i in 0 until 9) {
            for (d in '0'..'9') {
                if (d == valid[i]) continue
                val changed = valid.replaceRange(i, i + 1, d.toString())
                // a changed date part may also make the date impossible; either way it must not validate
                Egn.isValid(changed) shouldBe false
            }
        }
    }

    @Test
    fun `eik accepts a hand-checked number and rejects a changed one`() {
        // 831650349: 8+6+3+24+25+0+21+32 = 119, 119 mod 11 = 9
        Eik.isValid("831650349") shouldBe true
        Eik.isValid("831650348") shouldBe false
        Eik.isValid("83165034") shouldBe false
        Eik.isValid("83165034X") shouldBe false
    }

    @Test
    fun `eik uses the second weight set when the first remainder is ten`() {
        // find a prefix whose first remainder is 10 and check the fallback path agrees with the rule
        var found = 0
        for (n in 10_000_000..10_002_000) {
            val eight = n.toString()
            val first = (0 until 8).sumOf { eight[it].digitToInt() * (it + 1) } % 11
            if (first != 10) continue
            val second = (0 until 8).sumOf { eight[it].digitToInt() * (it + 3) } % 11
            val expected = if (second == 10) 0 else second
            Eik.isValid(eight + expected) shouldBe true
            found++
        }
        (found > 0) shouldBe true
    }

    @Test
    fun `eik validates thirteen digit branch numbers`() {
        val base = "831650349"
        // thirteen digits = nine of the company + three of the branch + one check digit;
        // the check covers digits 9 to 12
        val branch = "001"
        val sum = intArrayOf(2, 7, 3, 5).mapIndexed { i, w -> (base + branch)[8 + i].digitToInt() * w }.sum()
        val rem = sum % 11
        val check = if (rem == 10) 0 else rem
        Eik.isValid(base + branch + check) shouldBe true
        Eik.isValid(base + branch + ((check + 1) % 10)) shouldBe false
    }

    @Test
    fun `lnch check digit is the weighted sum mod ten`() {
        // 100000000 -> 1*21 = 21 -> 1
        Lnch.isValid("1000000001") shouldBe true
        Lnch.isValid("1000000002") shouldBe false
    }

    @Test
    fun `iban validates the published examples`() {
        Iban.isValid("BG80BNBG96611020345678") shouldBe true
        Iban.isBulgarian("BG80 BNBG 9661 1020 3456 78") shouldBe true
        Iban.isValid("GB82WEST12345698765432") shouldBe true
        Iban.isBulgarian("GB82WEST12345698765432") shouldBe false
        Iban.isValid("BG81BNBG96611020345678") shouldBe false
        Iban.isValid("BG80") shouldBe false
    }

    @Test
    fun `synthetic identities always pass validation and are reproducible`() {
        val a = Synthetic(seed = 7)
        val b = Synthetic(seed = 7)
        repeat(500) {
            val p = a.person()
            p shouldBe b.person()
            Egn.isValid(p.egn) shouldBe true
            Iban.isBulgarian(p.iban) shouldBe true
            Eik.isValid(a.eik()) shouldBe true
            b.eik()
        }
    }
}

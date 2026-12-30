package bg.taxfiller.jurisdictions.bg.testing

import bg.taxfiller.jurisdictions.bg.Egn
import bg.taxfiller.jurisdictions.bg.Eik
import bg.taxfiller.jurisdictions.bg.Lnch
import bg.taxfiller.validation.Iban
import java.time.LocalDate
import kotlin.random.Random

/**
 * Synthetic Bulgarian test identities with valid checksums (moved from libs/validation in CY11). Never real people:
 * names are obviously fake and numbers are generated from a seed. A test fixture of the Bulgarian adapter: services'
 * tests take it with `testImplementation(testFixtures(project(":jurisdictions:bg")))`, never their production code.
 */
class Synthetic(
    seed: Long = 42,
) {
    private val random = Random(seed)

    data class Person(
        val firstName: String,
        val middleName: String,
        val familyName: String,
        val egn: String,
        val iban: String,
    )

    data class Company(
        val name: String,
        val eik: String,
    )

    fun egn(
        birth: LocalDate = randomBirthDate(),
        male: Boolean = random.nextBoolean(),
    ): String {
        val month =
            when (birth.year) {
                in 1800..1899 -> birth.monthValue + 20
                in 1900..1999 -> birth.monthValue
                in 2000..2099 -> birth.monthValue + 40
                else -> throw IllegalArgumentException("year out of range: ${birth.year}")
            }
        val region = random.nextInt(0, 100)
        val sexDigit = random.nextInt(0, 5) * 2 + if (male) 0 else 1
        val nine = "%02d%02d%02d%02d%d".format(birth.year % 100, month, birth.dayOfMonth, region, sexDigit)
        return nine + Egn.checkDigit(nine)
    }

    /** A personal number of a foreigner (ЛНЧ) that is not also a valid ЕГН. */
    fun lnch(): String {
        while (true) {
            val nine = (1..9).joinToString("") { random.nextInt(0, 10).toString() }
            val value = nine + Lnch.checkDigit(nine)
            if (!Egn.isValid(value)) return value
        }
    }

    fun eik(): String {
        val eight = (1..8).joinToString("") { random.nextInt(0, 10).toString() }
        return eight + Eik.check9(eight + "0")
    }

    fun bulgarianIban(): String {
        val bban = "TEST" + "%06d".format(random.nextInt(0, 1_000_000)) + "%08d".format(random.nextInt(0, 100_000_000))
        return "BG" + Iban.checkDigits("BG", bban) + bban
    }

    fun person(): Person {
        val male = random.nextBoolean()
        return Person(
            firstName = if (male) "Тест" else "Теста",
            middleName = if (male) "Примеров" else "Примерова",
            familyName = (if (male) "Образцов" else "Образцова") + random.nextInt(1, 1000),
            egn = egn(male = male),
            iban = bulgarianIban(),
        )
    }

    /** A made-up child, born on [birth]: the default is a minor in every served tax year (the details checks refuse adults). */
    fun child(birth: LocalDate = LocalDate.of(2016, 5, 1)): Person = person().copy(egn = egn(birth))

    fun company(): Company = Company(name = "Примерна Фирма ${random.nextInt(1, 1000)} ЕООД", eik = eik())

    private fun randomBirthDate(): LocalDate = LocalDate.of(1950, 1, 1).plusDays(random.nextLong(0, 365L * 55))
}

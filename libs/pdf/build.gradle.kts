plugins {
    id("taxfiller.kotlin-library")
}

// Country-neutral PDF tools (CY15): bundled fonts with Cyrillic and euro glyphs, the page writer, money layout by style,
// document assembly (footer on every page, metadata, deterministic id) and an AcroForm filler. Plain Kotlin on Apache
// PDFBox, no framework. PDFBox logs through commons-logging; the services' Spring (spring-jcl) provides that API, so the
// jar is left out here and added for the tests only.
dependencies {
    api(libs.pdfbox) {
        exclude(group = "commons-logging")
    }
    testRuntimeOnly(libs.commons.logging)
}

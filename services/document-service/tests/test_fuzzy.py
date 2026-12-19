from docscan.pipeline.fuzzy import budget, contains_phrase, distance, find_in_lines, normalise

from .conftest import line_of, word


def test_normalise_folds_case_punctuation_and_latin_lookalikes():
    assert normalise("ЕИК:") == "еик"
    assert normalise("Cлужебна") == normalise("служебна")  # Latin C for Cyrillic С
    assert normalise("чл. 45, ал. 1") == "чл45ал1"
    assert normalise("  :; ") == ""


def test_budget_grows_with_length_and_is_capped():
    assert [budget(n) for n in (3, 4, 5, 9, 10, 40)] == [0, 0, 1, 1, 2, 2]
    assert budget(40, max_distance=1) == 1


def test_distance_basic_and_limit():
    assert distance("работодателя", "работодателя", 2) == 0
    assert distance("работодателя", "рабатодателя", 2) == 1
    assert distance("работодателя", "рабатодатля", 2) == 2
    assert distance("работодателя", "рабатодатл", 2) == 3  # limit + 1: too far
    assert distance("abc", "abcdefg", 2) == 3


def test_digits_are_expensive_to_edit():
    assert distance("чл45ал1", "чл45ал4", 2) > 2
    assert distance("чл45ал1", "чл45ал", 2) > 2


def test_phrase_found_despite_ocr_noise():
    lines = [line_of(0.1, ("Наименование", 0.1), ("на", 0.3), ("работадателя:", 0.4))]
    m = contains_phrase(lines, "Наименование на работодателя")
    assert m is not None
    assert m.dist == 1
    assert len(m.words) == 3


def test_phrase_found_across_split_and_merged_words():
    split = [line_of(0.1, ("Облагае", 0.1), ("м", 0.2), ("доход", 0.3))]
    merged = [line_of(0.1, ("Облагаемдоход", 0.1))]
    assert contains_phrase(split, "Облагаем доход") is not None
    assert contains_phrase(merged, "Облагаем доход") is not None


def test_digit_mismatch_is_not_a_match():
    lines = [line_of(0.1, ("по", 0.1), ("чл.", 0.2), ("45,", 0.3), ("ал.", 0.4), ("4", 0.5))]
    assert contains_phrase(lines, "чл. 45, ал. 4") is not None
    assert contains_phrase(lines, "чл. 45, ал. 1") is None


def test_short_phrases_must_match_exactly():
    lines = [line_of(0.1, ("ЕИК", 0.1)), line_of(0.2, ("ЕГК", 0.1))]
    found = find_in_lines(lines, "ЕИК")
    assert [m.line for m in found] == [0]


def test_matches_do_not_overlap_and_come_in_reading_order():
    lines = [line_of(0.1, ("Удържан", 0.1), ("данък", 0.2), ("Удържан", 0.5), ("данък", 0.6))]
    found = find_in_lines(lines, "Удържан данък")
    assert [m.start for m in found] == [0, 2]


def test_phrase_does_not_span_two_lines():
    lines = [[word("Удържан", 0.1, 0.1)], [word("данък", 0.1, 0.2)]]
    assert contains_phrase(lines, "Удържан данък") is None

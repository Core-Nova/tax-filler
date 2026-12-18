from docscan.pipeline.words import PageWords, group_lines, union_bbox

from .conftest import word


def test_group_lines_orders_top_to_bottom_left_to_right():
    ws = [word("b", 0.5, 0.20), word("a", 0.1, 0.205), word("c", 0.1, 0.30), word("d", 0.3, 0.1)]
    lines = group_lines(ws)
    assert [[w.text for w in ln] for ln in lines] == [["d"], ["a", "b"], ["c"]]


def test_group_lines_is_independent_of_input_order():
    ws = [word(str(i), 0.05 * i, 0.1 + 0.002 * (i % 2)) for i in range(8)]
    assert group_lines(ws) == group_lines(list(reversed(ws)))


def test_union_bbox_and_empty():
    assert union_bbox([]) is None
    box = union_bbox([word("a", 0.1, 0.1, 0.1), word("b", 0.3, 0.2, 0.1)])
    assert box == (0.1, 0.1, 0.4, 0.212)


def test_page_text_joins_lines():
    p = PageWords(0, [word("два", 0.3, 0.1), word("едно", 0.1, 0.1), word("три", 0.1, 0.3)])
    assert p.text() == "едно два три"

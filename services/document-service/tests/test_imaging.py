import numpy as np
import pytest

from docscan import imaging
from docscan_bg.samples import (
    make_document,
    perspective,
    render_image,
    rotate_photo,
    rotate_scan,
    shadow,
)


@pytest.fixture(scope="module")
def page() -> np.ndarray:
    return render_image(make_document("sb_45_1", "label_value", 1, 0).pdf)


def test_order_corners():
    pts = np.array([[90, 10], [10, 10], [10, 90], [90, 90]], np.float32)
    ordered = imaging.order_corners(pts)
    assert ordered.tolist() == [[10, 10], [90, 10], [90, 90], [10, 90]]


def test_full_frame_page_needs_no_warp(page):
    assert imaging.find_page_quad(page) is None


def test_page_on_dark_background_is_found_and_warped(page):
    photo = perspective(page, np.random.default_rng(3))
    quad = imaging.find_page_quad(photo)
    assert quad is not None
    w = photo.shape[1]
    assert quad[:, 0].min() > 0 and quad[:, 1].min() > 0 and quad[:, 0].max() < w
    flat = imaging.warp_to_page(photo, quad)
    ratio = flat.shape[1] / flat.shape[0]
    assert abs(ratio - 210 / 297) < 0.06  # an A4 page again


def test_no_distinct_page_means_no_quad():
    assert imaging.find_page_quad(np.full((300, 300), 120, np.uint8)) is None


@pytest.mark.parametrize("angle", [-5.0, -2.5, 0.0, 3.0, 5.0])
def test_deskew_recovers_the_angle(page, angle):
    skewed = rotate_scan(page, angle)
    estimated = imaging.estimate_skew(skewed)
    assert abs(estimated + angle) <= 0.6  # rotate by -angle to straighten


def test_deskew_leaves_straight_pages_alone(page):
    out, angle = imaging.deskew(page)
    assert angle == 0.0 and out is page


def test_blank_page_has_zero_skew():
    assert imaging.estimate_skew(np.full((500, 400), 255, np.uint8)) == 0.0


def test_illumination_normalisation_flattens_a_shadow(page):
    dark = shadow(page, 0.6)
    flat = imaging.normalise_illumination(dark)
    h, w = page.shape
    # paper brightness at both corners becomes similar
    tl, br = flat[10:60, 10:60].mean(), flat[h - 60 : h - 10, w - 60 : w - 10].mean()
    assert abs(float(tl) - float(br)) < 8
    assert (
        abs(float(dark[10:60, 10:60].mean()) - float(dark[h - 60 : h - 10, w - 60 : w - 10].mean()))
        > 50
    )


def test_sauvola_is_binary_and_keeps_ink(page):
    b = imaging.binarise_sauvola(page)
    assert set(np.unique(b)) <= {0, 255}
    ink_in = (page < 128).mean()
    ink_out = (b == 0).mean()
    assert 0.5 * ink_in < ink_out < 2.0 * ink_in


def test_upscale_targets_300_dpi_and_never_shrinks(page):
    out, scale = imaging.upscale_to_dpi(page)
    assert abs(out.shape[1] - 2480) <= 2 and scale > 1.5
    same, s = imaging.upscale_to_dpi(out)
    assert s == 1.0 and same is out


def test_rotate_keeps_frame_size_and_fills_corners(page):
    r = imaging.rotate(page, 10)
    assert r.shape == page.shape and r[0, 0] == 255


def test_preprocess_is_pure_and_deterministic(page):
    photo = rotate_photo(page, -5.0)
    before = photo.copy()
    a, b = imaging.preprocess(photo), imaging.preprocess(photo)
    assert np.array_equal(photo, before) and np.array_equal(a, b)
    assert a.ndim == 2 and a.shape[1] >= 2400
    binary = imaging.preprocess(photo, binarise=True)
    assert set(np.unique(binary)) <= {0, 255}

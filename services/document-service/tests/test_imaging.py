import numpy as np
import pytest

from docscan.pipeline import imaging
from docscan_bg.samples import (
    blur,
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
    assert quad[:, 0].min() > 0
    assert quad[:, 1].min() > 0
    assert quad[:, 0].max() < w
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
    assert angle == 0.0
    assert out is page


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
    assert abs(out.shape[1] - 2480) <= 2
    assert scale > 1.5
    same, s = imaging.upscale_to_dpi(out)
    assert s == 1.0
    assert same is out


def test_rotate_keeps_frame_size_and_fills_corners(page):
    r = imaging.rotate(page, 10)
    assert r.shape == page.shape
    assert r[0, 0] == 255


def test_preprocess_is_pure_and_deterministic(page):
    photo = rotate_photo(page, -5.0)
    before = photo.copy()
    a, b = imaging.preprocess(photo), imaging.preprocess(photo)
    assert np.array_equal(photo, before)
    assert np.array_equal(a, b)
    assert a.ndim == 2
    assert a.shape[1] >= 2400
    binary = imaging.preprocess(photo, binarise=True)
    assert set(np.unique(binary)) <= {0, 255}


# ------------------------------------------------------------------ Q11a: out-of-focus pages


def test_blur_estimate_grows_with_the_blur(page):
    sharp = imaging.estimate_blur(page)
    soft = imaging.estimate_blur(blur(page, 1.2))
    softer = imaging.estimate_blur(blur(page, 1.8))
    assert 0.6 < sharp < imaging.BLUR_MIN_SPREAD < soft < softer
    assert imaging.estimate_blur(np.full((200, 200), 255, np.uint8)) == 0.0  # no edges at all


def test_sharp_and_slightly_soft_photos_are_left_as_they_are(page):
    out, sigma = imaging.deblur(page)
    assert sigma == 0.0
    assert out is page
    _, sigma = imaging.deblur(blur(page, 0.6))
    assert sigma == 0.0


def test_an_out_of_focus_page_is_deconvolved_and_comes_out_sharper(page):
    soft = blur(page, 1.8)
    out, sigma = imaging.deblur(soft)
    assert 1.2 < sigma < 2.0
    assert out.shape == soft.shape
    assert out.dtype == np.uint8
    assert imaging.estimate_blur(out) < imaging.estimate_blur(soft) - 0.3


def test_deblur_is_deterministic(page):
    soft = blur(page, 1.4)
    a, _ = imaging.deblur(soft)
    b, _ = imaging.deblur(soft)
    assert np.array_equal(a, b)

"""Image preprocessing for photos and scans. Every step is a pure function on numpy arrays
(uint8, BGR or grayscale); no globals, no randomness."""

from __future__ import annotations

from functools import partial

import cv2
import numpy as np

A4_WIDTH_MM = 210.0
TARGET_DPI = 300
MIN_PAGE_AREA = 0.20  # a page quad must cover this share of the frame
FULL_FRAME_AREA = 0.97  # above this the page already fills the frame: no warp needed
PAGE_RATIO = (1.2, 1.65)  # long side / short side of a page quad (A4 is 1.414)
# Out-of-focus pages (Q11a): edge spread (px, estimate_blur) of a sharp print, the spread from which
# a page is deconvolved (phone photos with slight blur and noise stay under it), and the
# Richardson-Lucy iterations per pixel of extra blur.
SHARP_SPREAD = 0.85
BLUR_MIN_SPREAD = 1.22
DEBLUR_ITERATIONS_PER_PX = 60
DEBLUR_MAX_ITERATIONS = 150
MIN_EDGE_PIXELS = 200


def to_gray(img: np.ndarray) -> np.ndarray:
    return img if img.ndim == 2 else cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)


def order_corners(pts: np.ndarray) -> np.ndarray:
    """Order four points as top-left, top-right, bottom-right, bottom-left."""
    pts = np.asarray(pts, dtype=np.float32).reshape(4, 2)
    s = pts.sum(axis=1)
    d = np.diff(pts, axis=1).ravel()
    return np.array(
        [pts[np.argmin(s)], pts[np.argmin(d)], pts[np.argmax(s)], pts[np.argmax(d)]],
        dtype=np.float32,
    )


def find_page_quad(img: np.ndarray) -> np.ndarray | None:
    """Corners (tl, tr, br, bl) of the page, or None when there is no distinct page in the frame
    or it already fills the frame."""
    gray = to_gray(img)
    h, w = gray.shape
    scale = 800.0 / max(h, w) if max(h, w) > 800 else 1.0
    small = cv2.resize(gray, None, fx=scale, fy=scale, interpolation=cv2.INTER_AREA)
    blur = cv2.GaussianBlur(small, (5, 5), 0)
    _, mask = cv2.threshold(blur, 0, 255, cv2.THRESH_BINARY + cv2.THRESH_OTSU)
    # Fill text holes so the page is one solid blob.
    k = cv2.getStructuringElement(cv2.MORPH_RECT, (15, 15))
    mask = cv2.morphologyEx(mask, cv2.MORPH_CLOSE, k)
    contours, _ = cv2.findContours(mask, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    if not contours:
        return None
    c = max(contours, key=cv2.contourArea)
    frame_area = small.shape[0] * small.shape[1]
    if cv2.contourArea(c) < MIN_PAGE_AREA * frame_area:
        return None
    hull = cv2.convexHull(c)
    approx = cv2.approxPolyDP(hull, 0.02 * cv2.arcLength(hull, True), True)
    quad = approx.reshape(-1, 2) if len(approx) == 4 else cv2.boxPoints(cv2.minAreaRect(hull))
    quad = order_corners(quad)
    if cv2.contourArea(quad) > FULL_FRAME_AREA * frame_area:
        return None
    if not _page_shaped(quad):
        return None  # e.g. the bright half of a shaded page: not a page, keep the whole frame
    # A quad touching the frame on all sides is just the frame.
    return quad / scale


def _page_shaped(quad: np.ndarray) -> bool:
    """True when the quad's long side is about √2 times its short side (A4, allowing for the
    perspective of a photo)."""
    tl, tr, br, bl = quad
    width = (np.linalg.norm(tr - tl) + np.linalg.norm(br - bl)) / 2
    height = (np.linalg.norm(bl - tl) + np.linalg.norm(br - tr)) / 2
    short, long_ = sorted((float(width), float(height)))
    return short > 0 and PAGE_RATIO[0] <= long_ / short <= PAGE_RATIO[1]


def warp_to_page(img: np.ndarray, quad: np.ndarray) -> np.ndarray:
    tl, tr, br, bl = order_corners(quad)
    width = round(max(np.linalg.norm(tr - tl), np.linalg.norm(br - bl)))
    height = round(max(np.linalg.norm(bl - tl), np.linalg.norm(br - tr)))
    width, height = max(width, 2), max(height, 2)
    dst = np.array([[0, 0], [width - 1, 0], [width - 1, height - 1], [0, height - 1]], np.float32)
    m = cv2.getPerspectiveTransform(np.array([tl, tr, br, bl], np.float32), dst)
    return cv2.warpPerspective(
        img, m, (width, height), flags=cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE
    )


def rotate(img: np.ndarray, angle_deg: float, fill: int = 255) -> np.ndarray:
    """Rotate about the centre, keeping the frame size (positive = counter-clockwise)."""
    h, w = img.shape[:2]
    m = cv2.getRotationMatrix2D((w / 2, h / 2), angle_deg, 1.0)
    return cv2.warpAffine(
        img, m, (w, h), flags=cv2.INTER_CUBIC, borderMode=cv2.BORDER_CONSTANT, borderValue=fill
    )


def _skew_score(ink: np.ndarray, angle: float) -> float:
    """How sharp the horizontal projection profile of the ink is at this rotation."""
    profile = rotate(ink, angle, fill=0).sum(axis=1, dtype=np.float64)
    return float(np.sum(np.diff(profile) ** 2))


def estimate_skew(gray: np.ndarray, max_angle: float = 8.0) -> float:
    """Skew angle in degrees (rotate the image by this to straighten text lines), by maximising
    the variance of the horizontal projection profile of the ink."""
    h, w = gray.shape
    scale = 700.0 / max(h, w) if max(h, w) > 700 else 1.0
    small = cv2.resize(gray, None, fx=scale, fy=scale, interpolation=cv2.INTER_AREA)
    ink = cv2.adaptiveThreshold(
        small, 255, cv2.ADAPTIVE_THRESH_MEAN_C, cv2.THRESH_BINARY_INV, 25, 15
    )
    ink = cv2.medianBlur(ink, 3)
    if int(np.count_nonzero(ink)) < 50:
        return 0.0
    score = partial(_skew_score, ink)
    coarse = np.arange(-max_angle, max_angle + 1e-9, 0.5)
    best = max(coarse, key=lambda a: (score(float(a)), -abs(float(a))))
    fine = np.arange(best - 0.5, best + 0.5 + 1e-9, 0.1)
    best = max(fine, key=lambda a: (score(float(a)), -abs(float(a))))
    if score(float(best)) <= score(0.0) * 1.02:
        return 0.0
    return round(float(best), 2)


def deskew(img: np.ndarray, max_angle: float = 8.0) -> tuple[np.ndarray, float]:
    angle = estimate_skew(to_gray(img), max_angle)
    return (img if angle == 0.0 else rotate(img, angle)), angle


def normalise_illumination(gray: np.ndarray) -> np.ndarray:
    """Divide by an estimate of the paper background to flatten shadows and gradients."""
    h, w = gray.shape
    scale = 0.25
    small = cv2.resize(gray, None, fx=scale, fy=scale, interpolation=cv2.INTER_AREA)
    k = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (9, 9))
    bg = cv2.morphologyEx(small, cv2.MORPH_CLOSE, k)  # removes dark text
    bg = cv2.GaussianBlur(bg, (0, 0), 6)
    bg = cv2.resize(bg, (w, h), interpolation=cv2.INTER_LINEAR)
    out = cv2.divide(gray, np.maximum(bg, 1), scale=255)
    return out


def estimate_blur(gray: np.ndarray) -> float:
    """Edge spread in pixels of ``gray`` (0.0 when the page has too few edges to tell).

    A step edge blurred by a Gaussian of sigma s has a peak gradient of height / (s * sqrt(2 pi));
    the estimate is the median of local contrast (7 x 7 range) over that peak, taken on the Canny
    edges of strong strokes. A sharp print rendered at 150 dpi reads about 0.85 px."""
    g = gray.astype(np.float32)
    gx = cv2.Sobel(g, cv2.CV_32F, 1, 0, scale=1 / 8)
    gy = cv2.Sobel(g, cv2.CV_32F, 0, 1, scale=1 / 8)
    mag = np.sqrt(gx * gx + gy * gy)
    k = np.ones((7, 7), np.uint8)
    contrast = cv2.dilate(gray, k).astype(np.float32) - cv2.erode(gray, k).astype(np.float32)
    sel = (cv2.Canny(gray, 60, 150) > 0) & (contrast > 60) & (mag > 4)
    if int(np.count_nonzero(sel)) < MIN_EDGE_PIXELS:
        return 0.0
    return float(np.median(contrast[sel] / (np.sqrt(2 * np.pi) * mag[sel])))


def deconvolve(gray: np.ndarray, sigma: float, iterations: int) -> np.ndarray:
    """Richardson-Lucy deconvolution with a Gaussian point spread function of ``sigma`` px."""
    img = gray.astype(np.float32) / 255.0 + 1e-3
    est = img.copy()
    for _ in range(iterations):
        ratio = img / (cv2.GaussianBlur(est, (0, 0), sigma) + 1e-6)
        est = np.clip(est * cv2.GaussianBlur(ratio, (0, 0), sigma), 0.0, 1.2)
    return np.clip(est * 255.0, 0, 255).astype(np.uint8)


def deblur(gray: np.ndarray) -> tuple[np.ndarray, float]:
    """Sharpen an out-of-focus page (Q11a): when the edge spread is well above that of a sharp
    print, deconvolve with the extra blur (spreads add in quadrature). Returns the image and the
    sigma used (0.0: left as it was). Run before upscaling, at the capture's own resolution."""
    spread = estimate_blur(gray)
    if spread < BLUR_MIN_SPREAD:
        return gray, 0.0
    sigma = float(np.sqrt(spread * spread - SHARP_SPREAD * SHARP_SPREAD))
    iterations = min(round(DEBLUR_ITERATIONS_PER_PX * sigma), DEBLUR_MAX_ITERATIONS)
    return deconvolve(gray, sigma, iterations), round(sigma, 2)


def binarise_sauvola(gray: np.ndarray, window: int = 41, k: float = 0.2) -> np.ndarray:
    """Sauvola adaptive threshold (ink = 0, paper = 255)."""
    window |= 1
    g = gray.astype(np.float32)
    mean = cv2.boxFilter(g, -1, (window, window), borderType=cv2.BORDER_REPLICATE)
    sq = cv2.boxFilter(g * g, -1, (window, window), borderType=cv2.BORDER_REPLICATE)
    std = np.sqrt(np.maximum(sq - mean * mean, 0))
    thresh = mean * (1 + k * (std / 128.0 - 1))
    return np.where(g > thresh, 255, 0).astype(np.uint8)


def upscale_to_dpi(
    img: np.ndarray, target_dpi: int = TARGET_DPI, max_scale: float = 3.0
) -> tuple[np.ndarray, float]:
    """Scale so an A4-width page is about ``target_dpi`` wide; never downsizes."""
    target_w = A4_WIDTH_MM / 25.4 * target_dpi
    scale = min(max(target_w / img.shape[1], 1.0), max_scale)
    if scale <= 1.01:
        return img, 1.0
    out = cv2.resize(img, None, fx=scale, fy=scale, interpolation=cv2.INTER_CUBIC)
    return out, scale


def preprocess(
    img: np.ndarray, *, binarise: bool = False, target_dpi: int = TARGET_DPI
) -> np.ndarray:
    """Full chain: page warp, grayscale, deskew, illumination, deblur, upscale, optional
    binarisation."""
    quad = find_page_quad(img)
    page = warp_to_page(img, quad) if quad is not None else img
    gray = to_gray(page)
    gray, _ = deskew(gray)
    gray = normalise_illumination(gray)
    gray, _ = deblur(gray)
    gray, _ = upscale_to_dpi(gray, target_dpi)
    return binarise_sauvola(gray) if binarise else gray

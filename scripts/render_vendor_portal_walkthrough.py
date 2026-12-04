#!/usr/bin/env python3
"""Render a Trimble-branded Vendor Portal walkthrough PDF with screenshots."""

from __future__ import annotations

import argparse
from pathlib import Path

from reportlab.lib.colors import Color, white
from reportlab.lib.pagesizes import letter
from reportlab.lib.utils import ImageReader
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen import canvas

PAGE_W, PAGE_H = letter
LEFT = 36
RIGHT = PAGE_W - 36
WIDTH = RIGHT - LEFT

BLUE = Color(0x00 / 255, 0x63 / 255, 0xA3 / 255)
BLUE_DARK = Color(0x00 / 255, 0x4F / 255, 0x83 / 255)
YELLOW = Color(0xFB / 255, 0xAD / 255, 0x26 / 255)
GRAY = Color(0x25 / 255, 0x2A / 255, 0x2E / 255)
MUTED = Color(0x6A / 255, 0x6E / 255, 0x79 / 255)
PALE = Color(0xDC / 255, 0xED / 255, 0xF9 / 255)
LINE = Color(0xE0 / 255, 0xE1 / 255, 0xE9 / 255)


def fonts() -> dict[str, str]:
    candidates = [
        {
            "r": "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
            "b": "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
        },
        {
            "r": "/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf",
            "b": "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf",
        },
    ]
    for paths in candidates:
        if all(Path(p).exists() for p in paths.values()):
            if "VP-R" not in pdfmetrics.getRegisteredFontNames():
                pdfmetrics.registerFont(TTFont("VP-R", paths["r"]))
                pdfmetrics.registerFont(TTFont("VP-B", paths["b"]))
            return {"r": "VP-R", "b": "VP-B"}
    return {"r": "Helvetica", "b": "Helvetica-Bold"}


def wrap(text: str, font: str, size: float, width: float) -> list[str]:
    words = (text or "").split()
    if not words:
        return [""]
    lines: list[str] = []
    current = words[0]
    for word in words[1:]:
        trial = f"{current} {word}"
        if pdfmetrics.stringWidth(trial, font, size) <= width:
            current = trial
        else:
            lines.append(current)
            current = word
    lines.append(current)
    return lines


def header(c: canvas.Canvas, f: dict[str, str], title: str, subtitle: str) -> float:
    c.setFillColor(BLUE)
    c.rect(0, PAGE_H - 56, PAGE_W, 56, fill=1, stroke=0)
    c.setFillColor(YELLOW)
    c.rect(0, PAGE_H - 60, PAGE_W, 4, fill=1, stroke=0)
    c.setFillColor(white)
    c.setFont(f["b"], 18)
    c.drawString(LEFT, PAGE_H - 34, "Trimble")
    c.setFont(f["r"], 10)
    c.drawString(LEFT + 78, PAGE_H - 32, "Vendor Portal · TMT Fleet Maintenance")
    y = PAGE_H - 88
    c.setFillColor(BLUE_DARK)
    c.setFont(f["b"], 16)
    c.drawString(LEFT, y, title)
    y -= 16
    c.setFillColor(MUTED)
    c.setFont(f["r"], 9.5)
    for line in wrap(subtitle, f["r"], 9.5, WIDTH):
        c.drawString(LEFT, y, line)
        y -= 12
    return y - 8


def footer(c: canvas.Canvas, f: dict[str, str], page: int, total: int) -> None:
    c.setStrokeColor(LINE)
    c.setLineWidth(0.6)
    c.line(LEFT, 40, RIGHT, 40)
    c.setFillColor(MUTED)
    c.setFont(f["r"], 7.5)
    c.drawString(
        LEFT,
        28,
        "Trimble is a trademark of Trimble Inc. The globe and triangle mark is not reproduced.",
    )
    c.drawRightString(RIGHT, 28, f"Page {page} of {total}")


def draw_bullets(
    c: canvas.Canvas,
    f: dict[str, str],
    y: float,
    items: list[str],
    size: float = 9.5,
) -> float:
    c.setFillColor(GRAY)
    c.setFont(f["r"], size)
    for item in items:
        lines = wrap(item, f["r"], size, WIDTH - 14)
        c.circle(LEFT + 3, y + 2, 1.6, fill=1, stroke=0)
        for i, line in enumerate(lines):
            c.drawString(LEFT + 12, y, line)
            y -= size + 2
            if i == 0:
                c.setFillColor(GRAY)
        y -= 4
    return y


def fit_image(
    c: canvas.Canvas,
    path: Path,
    x: float,
    y_top: float,
    max_w: float,
    max_h: float,
) -> float:
    img = ImageReader(str(path))
    iw, ih = img.getSize()
    scale = min(max_w / iw, max_h / ih)
    w, h = iw * scale, ih * scale
    y = y_top - h
    c.setStrokeColor(LINE)
    c.setLineWidth(0.8)
    c.rect(x - 1, y - 1, w + 2, h + 2, fill=0, stroke=1)
    c.drawImage(img, x, y, width=w, height=h, preserveAspectRatio=True, mask="auto")
    return y - 10


def build(pdf_path: Path, shots: dict[str, Path]) -> None:
    f = fonts()
    c = canvas.Canvas(str(pdf_path), pagesize=letter)
    total = 5

    # Page 1 — Capability summary
    y = header(
        c,
        f,
        "What the Vendor Portal can do",
        "Secure vendor workspace interfaced to Trimble TMT Fleet Maintenance.",
    )
    c.setFillColor(BLUE_DARK)
    c.setFont(f["b"], 11)
    c.drawString(LEFT, y, "Capabilities at a glance")
    y -= 16
    y = draw_bullets(
        c,
        f,
        y,
        [
            "Vendor sign-in required — password assigned in TMT Vendor Master, alternate portal security token, or optional enterprise SSO (OIDC).",
            "Post TMT vendor repair orders assigned to the signed-in vendor.",
            "Receive assigned vendor ROs and submit repair estimates (authorized-amount enforcement; HTTP 417 when exceeded).",
            "Upload the final invoice PDF/image and send it to TMT vendor invoice scanning for AI extraction onto the RO.",
            "Dashboarding with filter by TMT shop — open workload, estimate queue, invoice/scan pipeline, and open value.",
            "Live Integration Toolkit mode or mock demo mode (TMT_MOCK) using the shared @tmt-fueling/tmt-client.",
        ],
    )
    y -= 6
    c.setFillColor(BLUE_DARK)
    c.setFont(f["b"], 11)
    c.drawString(LEFT, y, "Security protocols")
    y -= 14
    y = draw_bullets(
        c,
        f,
        y,
        [
            "tmtPassword — credential stored/assigned on the vendor record in TMT.",
            "portalToken — alternate shared secret or one-time token from fleet security.",
            "oidc — enterprise IdP when OIDC_ISSUER / OIDC_CLIENT_ID are configured.",
            "API routes for orders, estimates, invoices, and dashboards require a Bearer session after login.",
        ],
    )
    y -= 4
    c.setFillColor(PALE)
    c.roundRect(LEFT, y - 70, WIDTH, 70, 4, fill=1, stroke=0)
    c.setFillColor(BLUE_DARK)
    c.setFont(f["b"], 10)
    c.drawString(LEFT + 10, y - 18, "Demo sign-in (mock TMT)")
    c.setFillColor(GRAY)
    c.setFont(f["r"], 9)
    c.drawString(LEFT + 10, y - 34, "Vendor ID: VND-SPEEDCO")
    c.drawString(LEFT + 10, y - 48, "TMT password: TmtVendor!42")
    c.drawString(LEFT + 10, y - 62, "Portal token: PORTAL-SPEEDCO-DEMO")
    footer(c, f, 1, total)
    c.showPage()

    # Page 2 — Login
    y = header(
        c,
        f,
        "1. Vendor login",
        "Vendors authenticate before any repair orders, estimates, or invoices are available.",
    )
    y = draw_bullets(
        c,
        f,
        y,
        [
            "Select security protocol (TMT vendor password, portal token, or SSO).",
            "Enter TMT Vendor ID and the assigned credential, then Sign in.",
            "Session is scoped to that vendor; orders belonging to other vendors are rejected.",
        ],
    )
    if shots.get("login") and shots["login"].exists():
        y = fit_image(c, shots["login"], LEFT, y, WIDTH, 420)
    footer(c, f, 2, total)
    c.showPage()

    # Page 3 — Dashboard + shop filter
    y = header(
        c,
        f,
        "2. Shop dashboard",
        "Filter workload and open value by TMT shop after sign-in.",
    )
    y = draw_bullets(
        c,
        f,
        y,
        [
            "Metric cards: open orders, awaiting estimate, in progress, invoice pipeline.",
            "Shop performance table links each TMT shop; filter updates metrics and orders.",
            "Fleet staff can also post a vendor repair order assigned to the signed-in vendor.",
        ],
    )
    if shots.get("dashboard") and shots["dashboard"].exists():
        y = fit_image(c, shots["dashboard"], LEFT, y, WIDTH, 250)
    if shots.get("shop_filter") and shots["shop_filter"].exists():
        c.setFillColor(BLUE_DARK)
        c.setFont(f["b"], 10)
        c.drawString(LEFT, y, "Filtered to Dallas Central Shop")
        y -= 12
        fit_image(c, shots["shop_filter"], LEFT, y, WIDTH, 220)
    footer(c, f, 3, total)
    c.showPage()

    # Page 4 — Orders + estimate
    y = header(
        c,
        f,
        "3. Repair orders & estimates",
        "Vendors review assigned VROs and submit estimates back to TMT.",
    )
    y = draw_bullets(
        c,
        f,
        y,
        [
            "Repair orders list shows status, shop, unit, authorized amount, and estimate.",
            "On Assigned / Estimate Pending orders, enter labor and parts lines and submit.",
            "Totals above the authorized amount are rejected with TMT-style HTTP 417.",
        ],
    )
    if shots.get("orders") and shots["orders"].exists():
        y = fit_image(c, shots["orders"], LEFT, y, WIDTH, 230)
    if shots.get("estimate") and shots["estimate"].exists():
        c.setFillColor(BLUE_DARK)
        c.setFont(f["b"], 10)
        c.drawString(LEFT, y, "Estimate submitted to TMT")
        y -= 12
        fit_image(c, shots["estimate"], LEFT, y, WIDTH, 230)
    footer(c, f, 4, total)
    c.showPage()

    # Page 5 — Invoice scanning
    y = header(
        c,
        f,
        "4. Final invoice → TMT scanning",
        "Upload the vendor invoice and queue TMT AI invoice scanning on the RO.",
    )
    y = draw_bullets(
        c,
        f,
        y,
        [
            "Available when the RO is Estimate Approved, In Progress, or Invoice Pending.",
            "Provide invoice number, date, total, and PDF/image file.",
            "Portal posts to VendorInvoiceScan; status moves to Invoice Scanning with a scan job ID.",
        ],
    )
    if shots.get("invoice") and shots["invoice"].exists():
        fit_image(c, shots["invoice"], LEFT, y, WIDTH, 430)
    footer(c, f, 5, total)
    c.showPage()

    c.save()


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", required=True)
    parser.add_argument("--login")
    parser.add_argument("--dashboard")
    parser.add_argument("--shop-filter")
    parser.add_argument("--orders")
    parser.add_argument("--estimate")
    parser.add_argument("--invoice")
    args = parser.parse_args()
    out = Path(args.out)
    out.parent.mkdir(parents=True, exist_ok=True)
    shots = {
        "login": Path(args.login) if args.login else None,
        "dashboard": Path(args.dashboard) if args.dashboard else None,
        "shop_filter": Path(args.shop_filter) if args.shop_filter else None,
        "orders": Path(args.orders) if args.orders else None,
        "estimate": Path(args.estimate) if args.estimate else None,
        "invoice": Path(args.invoice) if args.invoice else None,
    }
    build(out, {k: v for k, v in shots.items() if v})
    print(out)


if __name__ == "__main__":
    main()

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
        for line in lines:
            c.drawString(LEFT + 12, y, line)
            y -= size + 2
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


def page_shot(
    c: canvas.Canvas,
    f: dict[str, str],
    page: int,
    total: int,
    title: str,
    subtitle: str,
    bullets: list[str],
    shot: Path | None,
    max_h: float = 420,
) -> None:
    y = header(c, f, title, subtitle)
    y = draw_bullets(c, f, y, bullets)
    if shot and shot.exists():
        fit_image(c, shot, LEFT, y, WIDTH, max_h)
    footer(c, f, page, total)
    c.showPage()


def build(pdf_path: Path, shots: dict[str, Path | None]) -> None:
    f = fonts()
    c = canvas.Canvas(str(pdf_path), pagesize=letter)
    total = 8

    y = header(
        c,
        f,
        "What the Vendor Portal can do",
        "Vendor repair lifecycle, optional AI invoice audit, and shop performance monitoring for TMT Fleet Maintenance.",
    )
    c.setFillColor(BLUE_DARK)
    c.setFont(f["b"], 11)
    c.drawString(LEFT, y, "Vendor workspace")
    y -= 14
    y = draw_bullets(
        c,
        f,
        y,
        [
            "Sign in with TMT Vendor Master password, portal token, or optional SSO.",
            "Ask clarifying questions on an assigned repair order (threaded Q&A).",
            "Submit estimates with labor hours; compare to standard repair time (SRT) when published.",
            "Await shop approval; start work only after approval; upload final invoice to TMT scanning.",
            "Optionally select AI invoice audit on upload (never automatic).",
        ],
    )
    c.setFillColor(BLUE_DARK)
    c.setFont(f["b"], 11)
    c.drawString(LEFT, y, "Shop portal")
    y -= 14
    y = draw_bullets(
        c,
        f,
        y,
        [
            "Operations dashboard filtered by TMT shop (questions, approvals, invoice pipeline).",
            "Approve or reject vendor estimates; answer vendor questions with notes.",
            "Manually run AI invoice audit for parts pricing, regional labor, duplicates, and recommendations.",
            "Vendor performance: invoice vs estimate, estimated/actual labor vs SRT, on-time %, approval turnaround.",
        ],
    )
    c.setFillColor(PALE)
    c.roundRect(LEFT, y - 78, WIDTH, 78, 4, fill=1, stroke=0)
    c.setFillColor(BLUE_DARK)
    c.setFont(f["b"], 10)
    c.drawString(LEFT + 10, y - 18, "Mock demo logins")
    c.setFillColor(GRAY)
    c.setFont(f["r"], 9)
    c.drawString(LEFT + 10, y - 36, "Vendor: VND-SPEEDCO  /  TmtVendor!42")
    c.drawString(LEFT + 10, y - 52, "Shop (all): SHOP-ALL  /  ShopPortal!42")
    c.drawString(LEFT + 10, y - 68, "Shop (Dallas): SHOP-DAL01  /  ShopPortal!42")
    footer(c, f, 1, total)
    c.showPage()

    page_shot(
        c,
        f,
        2,
        total,
        "1. Sign-in",
        "Vendors and shop staff authenticate before any repair activity.",
        [
            "Choose Vendor workspace or Shop portal, then TMT password or portal token.",
            "Sessions are scoped: vendors see only their orders; shops can approve and monitor.",
        ],
        shots.get("login"),
        430,
    )

    page_shot(
        c,
        f,
        3,
        total,
        "2. Vendor workspace",
        "My work dashboard and assigned repair orders from TMT.",
        [
            "Metrics for questions, estimates awaiting approval, in-progress work, and invoice pipeline.",
            "Open an order to walk the lifecycle: questions → estimate → approval → work → invoice.",
        ],
        shots.get("vendor_dashboard"),
        400,
    )

    page_shot(
        c,
        f,
        4,
        total,
        "3. Questions, estimate & SRT",
        "Vendor asks questions, submits labor hours against standard repair time, awaits approval.",
        [
            "Q&A thread with the shop for clarifications before estimating.",
            "Estimate lines include labor hours; SRT displays when published for the job.",
            "Totals above authorized amount are rejected; submitted estimates wait for shop approval.",
        ],
        shots.get("vendor_estimate"),
        380,
    )

    page_shot(
        c,
        f,
        5,
        total,
        "4. Work & final invoice",
        "After approval the vendor starts work and posts the invoice into TMT scanning.",
        [
            "Start work / mark ready for invoice on approved orders.",
            "Upload PDF invoice with actual labor hours → TMT vendor invoice scanning job.",
            "Optional checkbox: Also run AI invoice audit on upload.",
        ],
        shots.get("vendor_invoice"),
        380,
    )

    page_shot(
        c,
        f,
        6,
        total,
        "5. AI invoice audit (manual)",
        "Opt-in review of parts pricing, regional labor, duplicates, and payment recommendations.",
        [
            "Run from order detail (shop or vendor) or select on invoice upload — never automatic.",
            "Checks parts vs regional/OEM ceilings, labor vs regional index and SRT, duplicate parts, estimate/authorization gaps.",
            "Returns verdict (Approve / Approve with exceptions / Hold for correction), open amount, findings, and recommendations.",
            "Demo order VRO-09991 is seeded with duplicate and pricing findings for walkthrough.",
        ],
        shots.get("ai_audit"),
        360,
    )

    page_shot(
        c,
        f,
        7,
        total,
        "6. Shop approvals",
        "Fleet shop answers questions and approves or rejects estimates.",
        [
            "Operations shows questions open and estimates awaiting approval by TMT shop.",
            "Approve/reject with notes that appear on the vendor order; vendor may then begin work.",
        ],
        shots.get("shop_approve"),
        400,
    )

    page_shot(
        c,
        f,
        8,
        total,
        "7. Vendor performance vs estimates & SRT",
        "Shop monitoring of estimate accuracy and labor against standard repair times.",
        [
            "Invoice vs estimate variance %.",
            "Estimated labor vs SRT % and actual labor vs SRT % when guide times exist.",
            "On-time completion and average approval turnaround.",
        ],
        shots.get("shop_performance"),
        400,
    )

    c.save()


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", required=True)
    parser.add_argument("--login")
    parser.add_argument("--vendor-dashboard")
    parser.add_argument("--vendor-estimate")
    parser.add_argument("--vendor-invoice")
    parser.add_argument("--ai-audit")
    parser.add_argument("--shop-approve")
    parser.add_argument("--shop-performance")
    args = parser.parse_args()
    out = Path(args.out)
    out.parent.mkdir(parents=True, exist_ok=True)
    shots = {
        "login": Path(args.login) if args.login else None,
        "vendor_dashboard": Path(args.vendor_dashboard)
        if args.vendor_dashboard
        else None,
        "vendor_estimate": Path(args.vendor_estimate) if args.vendor_estimate else None,
        "vendor_invoice": Path(args.vendor_invoice) if args.vendor_invoice else None,
        "ai_audit": Path(args.ai_audit) if args.ai_audit else None,
        "shop_approve": Path(args.shop_approve) if args.shop_approve else None,
        "shop_performance": Path(args.shop_performance)
        if args.shop_performance
        else None,
    }
    build(out, shots)
    print(out)


if __name__ == "__main__":
    main()

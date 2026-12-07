#!/usr/bin/env python3
"""Compose a professionally narrated Trimble Vendor Portal walkthrough video."""

from __future__ import annotations

import math
import subprocess
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent
OUT = ROOT / "out"
SLIDES = ROOT / "slides-vendor"
CAPTURES = ROOT / "captures-vendor"
DOWNLOADS = ROOT.parent / "downloads"
W, H = 1280, 720

BLUE_DARK = (0, 79, 131)
BLUE = (0, 99, 163)
YELLOW = (251, 173, 38)
GRAY = (37, 42, 46)
STEEL = (170, 185, 198)
WHITE = (255, 255, 255)
PALE = (220, 237, 249)


def font(size: int, bold: bool = False) -> ImageFont.FreeTypeFont:
    path = (
        "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"
        if bold
        else "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"
    )
    return ImageFont.truetype(path, size)


def gradient_bg() -> Image.Image:
    img = Image.new("RGB", (W, H), BLUE_DARK)
    px = img.load()
    for y in range(H):
        t = y / (H - 1)
        r = int(BLUE_DARK[0] * (1 - t) + GRAY[0] * t)
        g = int(BLUE_DARK[1] * (1 - t) + GRAY[1] * t)
        b = int(BLUE_DARK[2] * (1 - t) + GRAY[2] * t)
        for x in range(W):
            boost = 10 * math.sin((x + y) * 0.004)
            px[x, y] = (
                min(255, max(0, int(r + boost * 0.15))),
                min(255, max(0, int(g + boost * 0.3))),
                min(255, max(0, int(b + boost * 0.5))),
            )
    return img


def save(img: Image.Image, name: str) -> Path:
    SLIDES.mkdir(parents=True, exist_ok=True)
    path = SLIDES / name
    img.save(path, "PNG")
    return path


def slide_title() -> Path:
    img = gradient_bg()
    d = ImageDraw.Draw(img)
    d.rectangle([0, 0, W, 8], fill=YELLOW)
    d.rectangle([0, H - 90, W, H], fill=(0, 50, 85))
    d.text((64, 160), "TRIMBLE", font=font(28, True), fill=YELLOW)
    d.text((64, 210), "Vendor Portal", font=font(72, True), fill=WHITE)
    d.text(
        (64, 310),
        "TMT Fleet Maintenance",
        font=font(32),
        fill=(210, 220, 230),
    )
    d.text(
        (64, 370),
        "Secure vendor ROs · Estimates · AI invoice audit · Shop dashboards",
        font=font(22),
        fill=STEEL,
    )
    d.text(
        (64, H - 55),
        "Professionally narrated capability walkthrough",
        font=font(20),
        fill=WHITE,
    )
    return save(img, "00-title.png")


def slide_security() -> Path:
    img = gradient_bg()
    d = ImageDraw.Draw(img)
    d.rectangle([0, 0, W, 8], fill=YELLOW)
    d.text((64, 36), "TRIMBLE", font=font(20, True), fill=YELLOW)
    d.text((64, 72), "Vendor sign-in required", font=font(40, True), fill=WHITE)
    d.text(
        (64, 130),
        "Authenticate before orders, estimates, or invoices",
        font=font(22),
        fill=STEEL,
    )
    items = [
        ("TMT vendor password", "Assigned on the Vendor Master record in TMT"),
        ("Portal security token", "Alternate shared secret from fleet security"),
        ("Enterprise SSO (OIDC)", "Optional IdP when configured for the tenant"),
    ]
    y = 200
    for title, body in items:
        d.rounded_rectangle([64, y, W - 64, y + 110], radius=12, fill=(0, 70, 115))
        d.rectangle([64, y, 74, y + 110], fill=YELLOW)
        d.text((96, y + 24), title, font=font(26, True), fill=WHITE)
        d.text((96, y + 64), body, font=font(20), fill=(200, 210, 220))
        y += 130
    return save(img, "01-security.png")


def slide_capabilities() -> Path:
    img = gradient_bg()
    d = ImageDraw.Draw(img)
    d.rectangle([0, 0, W, 8], fill=YELLOW)
    d.text((64, 36), "TRIMBLE", font=font(20, True), fill=YELLOW)
    d.text((64, 72), "What the portal can do", font=font(40, True), fill=WHITE)
    items = [
        "01   Secure vendor / shop login with TMT credentials",
        "02   Vendor questions, estimates, SRT, and approvals",
        "03   Final invoice upload to TMT scanning",
        "04   Shop-only AI invoice audit with recommendations",
        "05   Shop operations and estimate approvals",
        "06   Vendor performance vs estimates and SRT",
    ]
    y = 160
    for item in items:
        d.rounded_rectangle([64, y, W - 64, y + 68], radius=10, fill=(0, 70, 115))
        d.rectangle([64, y, 72, y + 68], fill=YELLOW)
        d.text((96, y + 18), item, font=font(24, True), fill=WHITE)
        y += 80
    return save(img, "02-capabilities.png")


def slide_close() -> Path:
    img = gradient_bg()
    d = ImageDraw.Draw(img)
    d.rectangle([0, 0, W, 8], fill=YELLOW)
    d.rectangle([0, H - 90, W, H], fill=(0, 50, 85))
    d.text((64, 200), "TRIMBLE", font=font(28, True), fill=YELLOW)
    d.text((64, 250), "Thank you", font=font(72, True), fill=WHITE)
    d.text(
        (64, 350),
        "Vendor Portal  ·  TMT Fleet Maintenance",
        font=font(28),
        fill=(200, 210, 220),
    )
    d.text(
        (64, 410),
        "Login  →  Estimate  →  Invoice  →  AI audit  →  Shop performance",
        font=font(22),
        fill=STEEL,
    )
    d.text(
        (64, H - 55),
        "Integration Toolkit  ·  VendorEstimate  ·  VendorInvoiceScan  ·  InvoiceAudit",
        font=font(18),
        fill=WHITE,
    )
    return save(img, "99-close.png")


def frame_capture(
    capture: Path,
    eyebrow: str,
    title: str,
    name: str,
    focus: str = "top",
) -> Path:
    img = gradient_bg()
    d = ImageDraw.Draw(img)
    d.rectangle([0, 0, W, 8], fill=YELLOW)
    d.text((64, 24), "TRIMBLE", font=font(18, True), fill=YELLOW)
    d.text((64, 52), eyebrow, font=font(18), fill=STEEL)
    d.text((64, 80), title, font=font(30, True), fill=WHITE)

    shot = Image.open(capture).convert("RGB")
    frame = (48, 130, W - 48, H - 28)
    fw, fh = frame[2] - frame[0], frame[3] - frame[1]
    d.rounded_rectangle(
        [frame[0], frame[1], frame[2], frame[3]],
        radius=14,
        fill=(12, 18, 24),
    )

    sw, sh = shot.size
    target_aspect = fw / fh
    src_aspect = sw / sh
    if src_aspect > target_aspect:
        new_w = int(sh * target_aspect)
        left = (sw - new_w) // 2
        shot = shot.crop((left, 0, left + new_w, sh))
    else:
        new_h = int(sw / target_aspect)
        if focus == "bottom":
            top = max(0, sh - new_h)
        elif focus == "middle":
            top = max(0, (sh - new_h) // 2)
        else:
            top = max(0, min((sh - new_h) // 8, sh - new_h))
        shot = shot.crop((0, top, sw, min(sh, top + new_h)))

    shot = shot.resize((fw - 24, fh - 24), Image.Resampling.LANCZOS)
    img.paste(shot, (frame[0] + 12, frame[1] + 12))
    return save(img, name)


def parse_vtt(path: Path) -> list[tuple[float, float, str]]:
    cues: list[tuple[float, float, str]] = []
    lines = path.read_text(encoding="utf-8").splitlines()
    i = 0

    def to_sec(t: str) -> float:
        t = t.strip().replace(",", ".")
        parts = t.split(":")
        if len(parts) == 3:
            h, m, s = parts
            return int(h) * 3600 + int(m) * 60 + float(s)
        m, s = parts
        return int(m) * 60 + float(s)

    while i < len(lines):
        line = lines[i].strip()
        if "-->" in line:
            start_s, end_s = [p.strip() for p in line.split("-->")]
            end_s = end_s.split()[0]
            start, end = to_sec(start_s), to_sec(end_s)
            i += 1
            text_parts: list[str] = []
            while i < len(lines) and lines[i].strip():
                text_parts.append(lines[i].strip())
                i += 1
            cues.append((start, end, " ".join(text_parts)))
        else:
            i += 1
    return cues


def audio_duration(path: Path) -> float:
    return float(
        subprocess.check_output(
            [
                "ffprobe",
                "-v",
                "error",
                "-show_entries",
                "format=duration",
                "-of",
                "default=nk=1:nw=1",
                str(path),
            ],
            text=True,
        ).strip()
    )


def build() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    DOWNLOADS.mkdir(parents=True, exist_ok=True)

    audio = OUT / "Trimble-Vendor-Portal-Walkthrough.mp3"
    vtt = OUT / "Trimble-Vendor-Portal-Walkthrough.vtt"
    if not audio.exists():
        raise SystemExit(f"Missing narration audio: {audio}")

    duration = audio_duration(audio)
    cues = parse_vtt(vtt) if vtt.exists() else []

    # Prefer paragraph boundaries from VTT cue groups; fall back to fixed timeline.
    # Narration has 9 paragraphs → map to 9 visual beats + close.
    title = slide_title()
    security = slide_security()
    close = slide_close()

    login = frame_capture(
        CAPTURES / "01-login.png",
        "Step 1",
        "Vendor or shop sign-in",
        "cap-login.png",
    )
    dashboard = frame_capture(
        CAPTURES / "02-dashboard.png",
        "Vendor workspace",
        "My work — repair lifecycle at a glance",
        "cap-dashboard.png",
    )
    workflow = frame_capture(
        CAPTURES / "04-orders.png",
        "Vendor order",
        "Questions · estimate · SRT · approval path",
        "cap-workflow.png",
        focus="middle",
    )
    estimate = frame_capture(
        CAPTURES / "05-estimate.png",
        "Vendor estimate",
        "Submit estimate — awaiting shop approval",
        "cap-estimate.png",
        focus="middle",
    )
    invoice = frame_capture(
        CAPTURES / "06-invoice.png"
        if (CAPTURES / "06-invoice.png").exists()
        else CAPTURES / "08-ai-audit-before.png",
        "Vendor invoice",
        "Upload final invoice → TMT scanning",
        "cap-invoice.png",
        focus="middle",
    )
    ai_audit = frame_capture(
        CAPTURES / "09-ai-audit-result.png"
        if (CAPTURES / "09-ai-audit-result.png").exists()
        else CAPTURES / "08-ai-audit-before.png",
        "Shop AI invoice audit",
        "Shop-only · parts · labor · duplicates · recommendations",
        "cap-ai-audit.png",
        focus="middle",
    )
    shop_ops_path = (
        CAPTURES / "02b-shop-ops.png"
        if (CAPTURES / "02b-shop-ops.png").exists()
        else CAPTURES / "02-dashboard.png"
    )
    shop_ops = frame_capture(
        shop_ops_path,
        "Shop operations",
        "Questions open · estimates awaiting approval",
        "cap-shop-ops.png",
    )
    shop_approve = frame_capture(
        CAPTURES / "03-shop-filter.png",
        "Shop approval",
        "Answer questions · approve or reject estimate",
        "cap-shop-approve.png",
        focus="middle",
    )
    performance = frame_capture(
        CAPTURES / "07-post-ro.png",
        "Shop performance",
        "Estimates vs invoice · labor vs standard repair time",
        "cap-performance.png",
    )

    visuals = [
        title,
        security,
        login,
        dashboard,
        workflow,
        estimate,
        invoice,
        ai_audit,
        shop_ops,
        shop_approve,
        performance,
        close,
    ]

    cue_starts = [c[0] for c in cues] if cues else []
    # Map narration paragraphs to visual beats; last holds to audio end.
    chosen = [
        0.0,
        cue_starts[1] if len(cue_starts) > 1 else 9.5,
        cue_starts[2] if len(cue_starts) > 2 else 14.5,
        cue_starts[3] if len(cue_starts) > 3 else 19.6,
        cue_starts[4] if len(cue_starts) > 4 else 35.0,
        cue_starts[5] if len(cue_starts) > 5 else 43.7,
        cue_starts[6] if len(cue_starts) > 6 else 54.8,
        cue_starts[7] if len(cue_starts) > 7 else 65.2,
        cue_starts[8] if len(cue_starts) > 8 else 73.6,
        cue_starts[9] if len(cue_starts) > 9 else 81.4,
        cue_starts[10] if len(cue_starts) > 10 else 94.5,
        cue_starts[11] if len(cue_starts) > 11 else 108.0,
    ]
    timeline: list[tuple[float, float, Path]] = []
    for i, vis in enumerate(visuals):
        start = chosen[i]
        end = chosen[i + 1] if i + 1 < len(chosen) else duration
        if end <= start:
            end = min(duration, start + 1.5)
        timeline.append((start, end, vis))
    timeline[-1] = (timeline[-1][0], duration, close)

    concat_list = OUT / "vendor_concat.txt"
    segment_files: list[Path] = []
    for idx, (start, end, img_path) in enumerate(timeline):
        seg_dur = max(0.35, end - start)
        seg = OUT / f"vendor_seg_{idx:02d}.mp4"
        fade_out_start = max(0.0, seg_dur - 0.3)
        subprocess.check_call(
            [
                "ffmpeg",
                "-y",
                "-loop",
                "1",
                "-i",
                str(img_path),
                "-t",
                f"{seg_dur:.3f}",
                "-vf",
                f"fade=t=in:st=0:d=0.3,fade=t=out:st={fade_out_start:.3f}:d=0.3,format=yuv420p",
                "-r",
                "30",
                "-c:v",
                "libx264",
                "-pix_fmt",
                "yuv420p",
                str(seg),
            ],
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )
        segment_files.append(seg)

    with concat_list.open("w", encoding="utf-8") as f:
        for seg in segment_files:
            f.write(f"file '{seg}'\n")

    silent = OUT / "vendor_video_silent.mp4"
    subprocess.check_call(
        [
            "ffmpeg",
            "-y",
            "-f",
            "concat",
            "-safe",
            "0",
            "-i",
            str(concat_list),
            "-c",
            "copy",
            str(silent),
        ],
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )

    final = OUT / "Trimble-Vendor-Portal-Walkthrough.mp4"
    subprocess.check_call(
        [
            "ffmpeg",
            "-y",
            "-i",
            str(silent),
            "-i",
            str(audio),
            "-c:v",
            "copy",
            "-c:a",
            "aac",
            "-b:a",
            "192k",
            "-shortest",
            "-movflags",
            "+faststart",
            str(final),
        ],
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )

    for name in [
        "Trimble-Vendor-Portal-Walkthrough.mp4",
        "Trimble-Vendor-Portal-Walkthrough.mp3",
    ]:
        src = OUT / name
        if src.exists():
            (DOWNLOADS / name).write_bytes(src.read_bytes())

    print(f"VIDEO={final}")
    print(f"MP3={audio}")
    print(f"DURATION={duration:.2f}")
    print(f"SEGMENTS={len(timeline)}")
    print(f"DOWNLOADS={DOWNLOADS}")


if __name__ == "__main__":
    build()

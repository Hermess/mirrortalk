from __future__ import annotations

from pathlib import Path

from PIL import Image, ImageDraw, ImageFont


ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "output" / "article_v2"


def font(size: int, bold: bool = False) -> ImageFont.FreeTypeFont:
    candidates = [
        "/System/Library/Fonts/PingFang.ttc",
        "/System/Library/Fonts/STHeiti Light.ttc",
        "/System/Library/Fonts/Supplemental/Arial Unicode.ttf",
    ]
    for path in candidates:
        if Path(path).exists():
            try:
                return ImageFont.truetype(path, size=size, index=1 if bold else 0)
            except Exception:
                return ImageFont.truetype(path, size=size)
    return ImageFont.load_default()


def round_rect(draw: ImageDraw.ImageDraw, xy, radius, fill, outline=None, width=1):
    draw.rounded_rectangle(xy, radius=radius, fill=fill, outline=outline, width=width)


def draw_cover(path: Path, size: tuple[int, int]) -> None:
    w, h = size
    img = Image.new("RGB", (w, h), "#f7f3ec")
    d = ImageDraw.Draw(img)

    ink = "#1f2933"
    muted = "#64748b"
    teal = "#0f766e"
    amber = "#d97706"
    red = "#bd1f1f"
    line = "#d7d0c4"

    d.rectangle([0, 0, w, int(h * 0.22)], fill="#e8f1ee")
    d.line([0, int(h * 0.22), w, int(h * 0.22)], fill="#c9d8d3", width=3)
    d.text((int(w * 0.065), int(h * 0.07)), "短语音输入失败  |  长语音工作流  |  AI Builder", fill=teal, font=font(int(h * 0.052), True))

    title_x = int(w * 0.065)
    title_y = int(h * 0.285)
    title_font = font(int(h * 0.13), True)
    d.text((title_x, title_y), "一次语音输入失败", fill=ink, font=title_font)
    d.text((title_x, title_y + int(h * 0.15)), "看懂AI产品的分水岭", fill=amber, font=title_font)

    sub_font = font(int(h * 0.052))
    d.text((title_x, title_y + int(h * 0.33)), "AI产品经理必须先成为真实用户，再谈产品判断", fill=muted, font=sub_font)

    # Bottom waveform, separated from all text.
    visual_left = int(w * 0.06)
    visual_right = int(w * 0.93)
    base_y = int(h * 0.83)
    count = 34
    step = (visual_right - visual_left) // count
    for i in range(count):
        x = visual_left + i * step
        height = int((0.035 + (i % 5) * 0.018 + (i % 3) * 0.01) * h)
        color = teal if i < 21 else "#c7beb2"
        d.line([x, base_y - height, x, base_y + height], fill=color, width=max(4, int(w / 260)))
    stop_x = visual_left + 22 * step
    d.line([stop_x, base_y - int(h * 0.14), stop_x, base_y + int(h * 0.075)], fill=red, width=max(5, int(w / 220)))
    pill_w = int(w * 0.11)
    pill_h = int(h * 0.095)
    round_rect(d, [stop_x - pill_w // 2, base_y - int(h * 0.22), stop_x + pill_w // 2, base_y - int(h * 0.22) + pill_h], 14, red)
    d.text((stop_x - int(pill_w * 0.25), base_y - int(h * 0.205)), "中断", fill="white", font=font(int(h * 0.052), True))

    label_y = int(h * 0.9)
    box_h = int(h * 0.065)
    box_w = int(w * 0.36)
    round_rect(d, [visual_left, label_y, visual_left + box_w, label_y + box_h], 12, "#fffdf8", line, 2)
    d.text((visual_left + int(w * 0.018), label_y + int(h * 0.012)), "短语音输入", fill=ink, font=font(int(h * 0.043), True))
    round_rect(d, [visual_right - box_w, label_y, visual_right, label_y + box_h], 12, "#fffdf8", line, 2)
    d.text((visual_right - box_w + int(w * 0.018), label_y + int(h * 0.012)), "长语音工作流", fill=teal, font=font(int(h * 0.043), True))

    img.save(path, quality=95)


def main() -> None:
    outputs = [
        (OUT / "wechat_cover_1200x511.png", (1200, 511)),
        (OUT / "wechat_cover_900x383.png", (900, 383)),
    ]
    for path, size in outputs:
        draw_cover(path, size)
        print(path)


if __name__ == "__main__":
    main()

from __future__ import annotations

import html
import textwrap
from pathlib import Path

from docx import Document
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Cm, Inches, Pt, RGBColor
from PIL import Image, ImageDraw, ImageFont


ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "output" / "article_v2"
OUT.mkdir(parents=True, exist_ok=True)

TITLE = "一次语音输入失败后，我更确信：AI产品经理必须先成为AI Builder"
SUBTITLE = "从短语音输入法到长语音工作流，看AI产品和组织转型的真实分水岭"


ARTICLE = [
    {
        "type": "lead",
        "text": (
            "昨天我做了一个很小的实验。因为家属在某个手机厂商做输入法，也一直提到他们在做AI时代的新输入法，"
            "我就没有继续用自己习惯的豆包语音，而是在会议场景里尝试他们的语音输入。我的想法很简单：如果不开会议记录助手，"
            "或者会议记录助手的流量打光了，能不能先用输入法把会议语音转成文字，再贴给AI整理成会议纪要。"
        ),
    },
    {
        "type": "p",
        "text": (
            "结果失败了。不是识别率的问题，而是产品定义的问题。主流语音输入法仍然是短语音架构：一两分钟后自动截断。"
            "我当时在持续和同事讲述，没有注意到录音已经停止，最后会议材料只留下了一半。"
        ),
    },
    {
        "type": "pull",
        "text": "这不是一个小功能缺口，而是一次新场景对旧产品定义的穿透。",
    },
    {
        "type": "h2",
        "text": "一、短语音解决聊天，长语音解决思考",
    },
    {
        "type": "p",
        "text": (
            "输入法团队过去理解的语音输入，大多是聊天场景：说一句，转一句，发出去。它服务的是“替代打字”。"
            "但AI时代的高频用户，正在把语音当成一种“思考采集器”：会议讨论、口述观点、复盘项目、生成文章、沉淀方案。"
        ),
    },
    {
        "type": "p",
        "text": (
            "这两个场景的底层任务完全不同。聊天输入追求短、快、即时发送；长语音工作流追求连续、低打扰、不中断、可回溯、可结构化。"
            "用户不是在输入一句话，而是在生产一份可被AI继续加工的原始材料。"
        ),
    },
    {
        "type": "p",
        "text": (
            "所以，真正的问题不是“语音输入法能不能更智能”，而是：它有没有意识到，AI时代的输入入口正在从键盘变成个人知识生产的第一层。"
        ),
    },
    {
        "type": "h2",
        "text": "二、很多AI产品经理没有变成自己的目标用户",
    },
    {
        "type": "p",
        "text": (
            "我觉得这件事暴露了一个更大的问题：很多标榜自己在做AI产品的产品经理，并没有成为AI产品的高频用户。"
            "他们理解的用户，仍然是过去那个“聊天、搜索、手敲、复制粘贴”的用户；但AI Builder的工作方式已经变了。"
        ),
    },
    {
        "type": "p",
        "text": (
            "张一鸣式的产品判断里，有一个很重要的维度：同理心是地基，工具只是中间层。AB测试和数据只能告诉你用户做了什么，"
            "但发现新需求，需要产品经理自己进入场景。你不在会议中连续口述过二十分钟，你就不会意识到“自动截断”不是小问题。"
            "你没有把语音稿交给AI生成过纪要、文章和方案，你就不会理解长语音后面连接的是一个生产链路。"
        ),
    },
    {
        "type": "p",
        "text": (
            "这也是为什么“会写Prompt”不等于AI产品经理。“AI Builder”也不只是会调用几个模型。真正的AI Builder，"
            "是在自己的工作里持续使用AI，把输入、检索、推理、生成、校验、发布都改造成新的流程。只有这样，他才有足够多的样本，"
            "能识别旧产品定义没有覆盖的新任务。"
        ),
    },
    {
        "type": "h2",
        "text": "三、旧架构不是慢一点，而是可能看不见新物种",
    },
    {
        "type": "p",
        "text": (
            "短语音限制本身可能来自很现实的历史原因：功耗、网络、服务成本、隐私、交互习惯、输入法浮窗生命周期。"
            "这些在过去都合理。但合理的旧约束，放到新场景里就会变成产品天花板。"
        ),
    },
    {
        "type": "p",
        "text": (
            "一旦产品从短语音变成长语音，系统要处理的就不只是录音时长。它还要处理断点续录、后台保活、实时转写、低延迟展示、"
            "说话人区分、隐私授权、云端成本、异常恢复、文本结构化、后续AI整理入口。"
            "如果团队一开始只是把它当作“语音输入延长一点”，它就会在工程和产品上都变得不知所措。"
        ),
    },
    {
        "type": "pull",
        "text": "AI产品不是给旧功能装一个模型，而是重新定义用户任务。",
    },
    {
        "type": "h2",
        "text": "四、传统组织的两个月设计，在AI时代可能已经过期",
    },
    {
        "type": "p",
        "text": (
            "这个问题在公司转型里也会反复出现。尤其是B端平台产品、大型系统产品、制造业相关产品，过去形成了一个很强的惯性："
            "先做详细架构设计，再评审，再排期，再开发。这样做的好处是质量可控，返工较少，适合硬件和传统平台工程。"
        ),
    },
    {
        "type": "p",
        "text": (
            "但AI产品的变化速度太快。这个月还在论证的方案，下个月模型能力、API形态、Agent框架、成本结构可能都变了。"
            "别人已经通过用户反馈迭代到3.0，你还在评审1.0。最后团队会陷入一个尴尬问题：1.0到底还做不做？"
        ),
    },
    {
        "type": "p",
        "text": (
            "这不是说传统企业应该放弃质量控制。相反，越是制造业、政企、B端平台，越不能用“快速试错”掩盖工程责任。"
            "关键是要把不同部分拆开：底层安全、权限、数据、合规、交付接口要稳；前台场景、用户工作流、模型组合、交互方式要快。"
        ),
    },
    {
        "type": "h2",
        "text": "五、不是All-in，而是建立Beta循环",
    },
    {
        "type": "p",
        "text": (
            "张一鸣有一个判断很值得放在这里：All-in有时候是一种偷懒，意思是“我不想再思考了，赌一把吧”。"
            "AI转型也一样。不是喊一句All-in AI，然后全公司都去做大而全平台；更有效的是先小验证，再扩大投入。"
        ),
    },
    {
        "type": "p",
        "text": (
            "对AI产品来说，比较合理的节奏应该是：7天做出可用原型，30天跑完一个真实Beta，60天固化一套可复用流程。"
            "每一轮都要留下badcase、用户样本、失败原因、成本数据和下一版假设。"
        ),
    },
    {
        "type": "p",
        "text": (
            "这套机制比“先写完厚厚的架构设计”更重要。因为AI产品最难的不是第一版功能，而是你能不能快速知道自己哪里错了。"
            "没有Beta循环，团队只会用旧经验解释新问题；有了Beta循环，组织才有机会从真实样本里更新认知。"
        ),
    },
    {
        "type": "h2",
        "text": "六、AI产品经理要被重新定义",
    },
    {
        "type": "p",
        "text": "我会用五个标准判断一个AI产品经理是否合格。",
    },
    {
        "type": "list",
        "items": [
            "第一，他是不是高频用户。不是体验过，而是每天把AI放进自己的工作流。",
            "第二，他有没有真实样本。能不能拿出会议、文档、代码、方案、复盘里的失败案例。",
            "第三，他是否懂技术边界。不需要亲自训练模型，但要理解上下文、延迟、成本、工具调用、数据闭环。",
            "第四，他是否能做小验证。不是上来写大规划，而是先把一个真实场景跑通。",
            "第五，他是否愿意修正自己。AI产品变化太快，固执比无知更危险。",
        ],
    },
    {
        "type": "p",
        "text": (
            "这里面最核心的是第一条。因为如果产品经理不是高频用户，他得到的信息永远是二手的。二手信息经过汇报、调研、竞品分析、"
            "老板偏好之后，会损失很多真实摩擦。最后做出来的东西看起来完整，但不解决关键痛点。"
        ),
    },
    {
        "type": "h2",
        "text": "七、真正的AI Native，不是给旧流程装AI",
    },
    {
        "type": "p",
        "text": (
            "从这次语音输入失败，我更确信一件事：AI Native不是“旧产品加AI能力”，而是重新理解用户的任务链路。"
            "输入法不只是输入法，它可能是会议助手的前置层、写作系统的采集层、个人知识库的入口、Agent工作流的触发器。"
        ),
    },
    {
        "type": "p",
        "text": (
            "企业转型也是一样。AI不是给旧产研流程加一个智能助手，而是要改写组织的操作系统：谁发现问题，谁提出假设，"
            "谁做Beta，谁收badcase，谁决定进入正式流程，谁维护可复用资产。"
        ),
    },
    {
        "type": "p",
        "text": (
            "如果这些机制不变，AI只会变成新的PPT材料。组织看起来很重视，实际还是旧流程、旧评审、旧周期、旧责任划分。"
            "这样做出来的AI产品，往往不是AI产品，而是带AI按钮的传统产品。"
        ),
    },
    {
        "type": "h2",
        "text": "结语：窗口属于认知更新快的人",
    },
    {
        "type": "p",
        "text": (
            "一次语音输入失败，看起来很小。但它暴露的是AI时代最重要的分水岭：谁还在按旧场景理解用户，谁已经进入新工作流。"
        ),
    },
    {
        "type": "p",
        "text": (
            "未来的AI产品经理，不是站在需求文档外面写功能列表的人，而是先把自己变成真实用户，再从真实摩擦里抽象产品方向的人。"
            "未来的科技型企业，也不是靠一次大战略完成转型，而是靠持续的Beta循环，让组织不断校正自己。"
        ),
    },
    {
        "type": "p",
        "text": (
            "平庸有重力，旧流程也有重力。AI时代的竞争，表面是模型和产品的竞争，底层是认知更新速度和组织学习速度的竞争。"
        ),
    },
]


XHS_CAPTION = """\
标题备选：
1. 一个输入法失败，暴露AI产品经理的真问题
2. AI产品经理不是会写Prompt的人
3. 为什么我说AI产品经理必须先成为AI Builder

小红书正文：
昨天开会时，我特意不用常用的豆包语音，试了一下某手机厂商的AI输入法语音。

结果不是识别错，而是录一半停了。

我突然意识到：很多AI产品还停留在旧场景里。

输入法团队理解的是“短语音聊天输入”：
说一句，转一句，发出去。

但AI时代的高频用户需要的是“长语音思考生产”：
会议、复盘、文章、方案、口述观点，然后交给AI整理。

这不是把语音时长拉长一点，而是用户任务变了。

我更确信一件事：
AI产品经理必须先成为AI Builder。

不是会写Prompt，而是每天把AI放进自己的工作流，真正遇到那些断点、截断、丢上下文、无法结构化的真实摩擦。

否则做出来的AI产品，很可能只是“带AI按钮的旧产品”。

企业AI转型也是一样。
不是All-in喊口号，也不是两个月写完大架构。
更现实的路径是：
7天原型，30天Beta，60天沉淀流程。

先让真实场景跑起来，再用badcase修正产品。

AI时代拼的不是谁口号更大，而是谁认知更新更快。

标签建议：
#AI产品经理 #AI产品 #AI工作流 #AI Native #组织转型 #产品思维 #张一鸣式思考 #输入法 #语音转文字 #职场效率
"""


def font(size: int, bold: bool = False) -> ImageFont.FreeTypeFont:
    candidates = [
        "/System/Library/Fonts/PingFang.ttc",
        "/System/Library/Fonts/STHeiti Light.ttc",
        "/Library/Fonts/Arial Unicode.ttf",
        "/System/Library/Fonts/Supplemental/Arial Unicode.ttf",
    ]
    for path in candidates:
        if Path(path).exists():
            try:
                return ImageFont.truetype(path, size=size, index=1 if bold else 0)
            except Exception:
                return ImageFont.truetype(path, size=size)
    return ImageFont.load_default()


def wrap_text(draw: ImageDraw.ImageDraw, text: str, font_obj: ImageFont.ImageFont, width: int) -> list[str]:
    lines: list[str] = []
    for raw in text.split("\n"):
        current = ""
        for ch in raw:
            trial = current + ch
            bbox = draw.textbbox((0, 0), trial, font=font_obj)
            if bbox[2] - bbox[0] <= width:
                current = trial
            else:
                if current:
                    lines.append(current)
                current = ch
        if current:
            lines.append(current)
    return lines


def round_rect(draw: ImageDraw.ImageDraw, xy, radius, fill, outline=None, width=1):
    draw.rounded_rectangle(xy, radius=radius, fill=fill, outline=outline, width=width)


def create_cover(path: Path, size=(1200, 675), xhs: bool = False):
    w, h = size
    img = Image.new("RGB", size, "#f7f3ec")
    draw = ImageDraw.Draw(img)
    charcoal = "#1e2428"
    teal = "#0f766e"
    orange = "#d97706"
    red = "#b91c1c"
    muted = "#65717d"

    draw.rectangle([0, 0, w, h], fill="#f7f3ec")
    draw.rectangle([0, 0, w, int(h * (0.16 if xhs else 0.18))], fill="#e8f1ee")
    draw.line([0, int(h * (0.16 if xhs else 0.18)), w, int(h * (0.16 if xhs else 0.18))], fill="#cad7d2", width=3)

    tag_font = font(28 if xhs else 23, True)
    draw.text((int(w * 0.08), int(h * 0.065)), "短语音 -> 长语音  |  旧产品 -> 新工作流", fill=teal, font=tag_font)

    title_font = font(76 if xhs else 62, True)
    title_x = int(w * 0.08)
    title_y = int(h * (0.23 if xhs else 0.26))
    title_lines = ["AI产品经理", "必须先成为", "AI Builder"] if xhs else ["AI产品经理", "必须先成为AI Builder"]
    line_gap = int(h * (0.105 if xhs else 0.13))
    for idx, line in enumerate(title_lines):
        draw.text((title_x, title_y + idx * line_gap), line, fill=orange if "AI Builder" in line else charcoal, font=title_font)

    sub_font = font(31 if xhs else 28)
    sub_y = title_y + len(title_lines) * line_gap + int(h * (0.045 if xhs else 0.02))
    sub = "一次语音输入失败，暴露AI产品和组织转型的分水岭"
    for i, line in enumerate(wrap_text(draw, sub, sub_font, int(w * (0.8 if xhs else 0.54)))):
        draw.text((title_x, sub_y + i * int(h * 0.038)), line, fill=muted, font=sub_font)

    # A separated visual zone: no text overlays the waveform.
    visual_top = int(h * (0.685 if xhs else 0.69))
    visual_left = int(w * 0.08)
    visual_right = int(w * 0.92)
    visual_h = int(h * (0.15 if xhs else 0.13))
    base_y = visual_top + visual_h // 2
    count = 26 if xhs else 30
    step = (visual_right - visual_left) // count
    for i in range(count):
        x = visual_left + i * step
        height = int((0.025 + (i % 5) * 0.012 + (i % 3) * 0.009) * h)
        color = teal if i < int(count * 0.64) else "#c8beb2"
        draw.line([x, base_y - height, x, base_y + height], fill=color, width=max(5, int(w / 230)))
    stop_x = visual_left + int(count * 0.66) * step
    draw.line([stop_x, visual_top, stop_x, visual_top + visual_h], fill=red, width=max(6, int(w / 190)))
    label_w = int(w * (0.13 if xhs else 0.11))
    label_h = int(h * (0.048 if xhs else 0.062))
    round_rect(draw, [stop_x - label_w // 2, visual_top - label_h - 12, stop_x + label_w // 2, visual_top - 12], 14, red)
    draw.text((stop_x - int(label_w * 0.28), visual_top - label_h - 3), "中断", fill="white", font=font(30 if xhs else 26, True))

    label_y = int(h * (0.84 if xhs else 0.86))
    box_h = int(h * (0.055 if xhs else 0.07))
    gap = int(w * 0.03)
    box_w = int((w * 0.84 - gap) / 2)
    old_x = int(w * 0.08)
    new_x = old_x + box_w + gap
    for x, eyebrow, title, color in [
        (old_x, "旧产品定义", "短语音输入", muted),
        (new_x, "新任务链路", "长语音工作流", teal),
    ]:
        round_rect(draw, [x, label_y, x + box_w, label_y + box_h], 16, "#fffdf8", "#d8d2c7", 2)
        draw.text((x + 22, label_y + int(box_h * 0.18)), eyebrow, fill=color, font=font(18 if not xhs else 22, True))
        draw.text((x + int(box_w * 0.42), label_y + int(box_h * 0.16)), title, fill=charcoal, font=font(24 if not xhs else 28, True))

    img.save(path, quality=95)


def create_diagram(path: Path):
    w, h = 1400, 760
    img = Image.new("RGB", (w, h), "#fbfaf7")
    draw = ImageDraw.Draw(img)
    charcoal = "#1f2933"
    teal = "#0f766e"
    orange = "#d97706"
    gray = "#64748b"

    draw.text((70, 58), "AI产品的分水岭", fill=charcoal, font=font(48, True))
    draw.text((72, 120), "从功能增强，转向任务链路重写。", fill=gray, font=font(28))

    columns = [
        ("旧产品定义", "短语音输入", ["一句话", "转文字", "发出去"], "#fff4e5", "#d97706"),
        ("新用户任务", "长语音工作流", ["连续采集", "实时转写", "结构化整理"], "#eef7f4", "#0f766e"),
        ("组织机制", "Beta循环", ["7天原型", "30天验证", "60天沉淀"], "#eef2ff", "#4f46e5"),
    ]
    card_w = 360
    gap = 70
    start_x = 90
    y0 = 205
    for idx, (eyebrow, title, items, fill, accent) in enumerate(columns):
        x = start_x + idx * (card_w + gap)
        round_rect(draw, [x, y0, x + card_w, y0 + 390], 28, "#ffffff", "#ddd6ca", 2)
        draw.text((x + 34, y0 + 34), eyebrow, fill=accent, font=font(25, True))
        draw.text((x + 34, y0 + 88), title, fill=charcoal, font=font(38, True))
        item_y = y0 + 160
        for item in items:
            round_rect(draw, [x + 34, item_y, x + card_w - 34, item_y + 56], 16, fill, "#d8d2c7", 1)
            draw.text((x + 58, item_y + 13), item, fill=charcoal, font=font(24))
            item_y += 70
        if idx < 2:
            ax = x + card_w + 22
            ay = y0 + 210
            draw.line([ax, ay, ax + gap - 44, ay], fill=orange, width=7)
            draw.polygon([(ax + gap - 44, ay), (ax + gap - 70, ay - 17), (ax + gap - 70, ay + 17)], fill=orange)

    round_rect(draw, [100, 650, 1300, 715], 20, "#1f2933")
    draw.text((142, 670), "判断：AI时代拼的不是谁口号更大，而是谁从真实摩擦里更新认知更快。", fill="#ffffff", font=font(27, True))
    img.save(path, quality=95)


def render_markdown() -> str:
    lines = [f"# {TITLE}", "", f"> {SUBTITLE}", ""]
    for block in ARTICLE:
        if block["type"] == "lead":
            lines.extend([block["text"], ""])
        elif block["type"] == "p":
            lines.extend([block["text"], ""])
        elif block["type"] == "h2":
            lines.extend([f"## {block['text']}", ""])
        elif block["type"] == "pull":
            lines.extend([f"> {block['text']}", ""])
        elif block["type"] == "list":
            for item in block["items"]:
                lines.append(f"- {item}")
            lines.append("")
    return "\n".join(lines)


def render_html(cover: str, diagram: str) -> str:
    def block_html(block: dict) -> str:
        if block["type"] == "lead":
            return f"<p class='lead'>{html.escape(block['text'])}</p>"
        if block["type"] == "p":
            return f"<p>{html.escape(block['text'])}</p>"
        if block["type"] == "pull":
            return f"<blockquote>{html.escape(block['text'])}</blockquote>"
        if block["type"] == "list":
            items = "".join(f"<li>{html.escape(item)}</li>" for item in block["items"])
            return f"<ul>{items}</ul>"
        return ""

    intro_blocks = []
    sections = []
    current = None
    for block in ARTICLE:
        if block["type"] == "h2":
            current = {"title": block["text"], "blocks": []}
            sections.append(current)
        elif current is None:
            intro_blocks.append(block)
        else:
            current["blocks"].append(block)

    page_items = []
    page_items.append(
        f"""
        <section class="book-page cover-page active">
          <div class="page-inner">
            <img class="cover-art" src="{html.escape(cover)}" alt="文章封面">
          </div>
        </section>
        """
    )
    toc = "".join(f"<li><span>{i + 1:02d}</span>{html.escape(section['title'])}</li>" for i, section in enumerate(sections))
    page_items.append(
        f"""
        <section class="book-page">
          <div class="page-inner">
            <p class="kicker">Reader</p>
            <h1>{html.escape(TITLE)}</h1>
            <p class="subtitle">{html.escape(SUBTITLE)}</p>
            <ol class="toc">{toc}</ol>
          </div>
        </section>
        """
    )
    page_items.append(
        f"""
        <section class="book-page">
          <div class="page-inner">
            <p class="kicker">Opening</p>
            <h2>开场：一次失败的实验</h2>
            {''.join(block_html(block) for block in intro_blocks)}
          </div>
        </section>
        """
    )
    for index, section in enumerate(sections):
        extra = ""
        if index == 2:
            extra = f"<img class='diagram' src='{html.escape(diagram)}' alt='AI产品任务链路图'>"
        page_items.append(
            f"""
            <section class="book-page">
              <div class="page-inner">
                <p class="kicker">Chapter {index + 1:02d}</p>
                <h2>{html.escape(section['title'])}</h2>
                {extra}
                {''.join(block_html(block) for block in section['blocks'])}
              </div>
            </section>
            """
        )
    pages = "".join(page_items)
    return f"""<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>{html.escape(TITLE)}</title>
  <style>
    :root {{
      --paper: #fffdf8;
      --ink: #1f2933;
      --muted: #69727d;
      --teal: #0f766e;
      --amber: #d97706;
      --line: #e8e0d5;
    }}
    * {{ box-sizing: border-box; }}
    body {{
      margin: 0;
      background: #e7e1d6;
      color: var(--ink);
      font-family: -apple-system, BlinkMacSystemFont, "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif;
      line-height: 1.82;
      letter-spacing: 0;
      overflow: auto;
    }}
    .reader {{
      min-height: 100vh;
      padding: 28px 18px 44px;
    }}
    .spread {{
      width: 720px;
      max-width: 100%;
      margin: 0 auto;
      display: grid;
      gap: 30px;
    }}
    .book-page {{
      position: relative;
      display: block;
      aspect-ratio: 3 / 4;
      background: #fffdf8;
      border: 1px solid rgba(90, 80, 68, .18);
      border-radius: 10px;
      box-shadow: 0 26px 70px rgba(38, 30, 20, .22);
      overflow: hidden;
    }}
    .book-page.active {{
      display: block;
    }}
    .page-inner {{
      height: 100%;
      padding: 46px 50px;
      overflow: auto;
    }}
    .cover-page .page-inner {{
      padding: 0;
      background: #f7f3ec;
    }}
    .cover-page {{
      min-height: auto;
    }}
    .cover-art {{
      width: 100%;
      height: 100%;
      object-fit: cover;
      display: block;
    }}
    .kicker {{
      margin: 0 0 12px;
      color: var(--teal);
      font-size: 13px;
      font-weight: 700;
      text-transform: uppercase;
    }}
    h1 {{
      margin: 0 0 16px;
      font-size: 34px;
      line-height: 1.22;
      letter-spacing: 0;
      color: #151a1e;
    }}
    h2 {{
      margin: 0 0 22px;
      font-size: 28px;
      line-height: 1.35;
      color: #0f3f3a;
      letter-spacing: 0;
    }}
    .subtitle {{
      margin: 0 0 22px;
      font-size: 17px;
      color: var(--muted);
      line-height: 1.65;
    }}
    .note {{
      padding: 12px 16px;
      border-left: 4px solid var(--teal);
      background: #eef7f4;
      color: #45515b;
      font-size: 14px;
    }}
    .lead {{
      font-size: 17px;
      color: #22272e;
    }}
    p {{
      margin: 16px 0;
      font-size: 16px;
      text-align: justify;
    }}
    blockquote {{
      margin: 24px 0;
      padding: 18px 20px;
      border-left: 5px solid var(--amber);
      background: #fff4e5;
      color: #51380b;
      font-size: 18px;
      font-weight: 700;
      line-height: 1.7;
    }}
    .diagram {{
      width: 100%;
      display: block;
      margin: 0 0 22px;
      border-radius: 8px;
      border: 1px solid var(--line);
    }}
    ul {{
      margin: 18px 0;
      padding-left: 22px;
      color: #27313a;
    }}
    li {{
      margin: 10px 0;
      font-size: 16px;
      line-height: 1.75;
    }}
    .toc {{
      list-style: none;
      margin: 30px 0 0;
      padding: 0;
      display: grid;
      gap: 12px;
    }}
    .toc li {{
      margin: 0;
      padding: 12px 14px;
      border-bottom: 1px solid var(--line);
      font-size: 18px;
    }}
    .toc span {{
      display: inline-block;
      width: 48px;
      color: var(--amber);
      font-weight: 700;
    }}
    .controls {{
      display: none;
      width: 720px;
      max-width: 100%;
      margin: 14px auto 0;
      grid-template-columns: 52px 1fr 52px;
      align-items: center;
      gap: 12px;
    }}
    button {{
      width: 52px;
      height: 44px;
      border: 1px solid rgba(90, 80, 68, .28);
      border-radius: 8px;
      background: #fffdf8;
      color: var(--ink);
      font-size: 22px;
      cursor: pointer;
    }}
    .progress {{
      height: 44px;
      display: grid;
      place-items: center;
      color: #51483e;
      background: rgba(255, 253, 248, .72);
      border-radius: 8px;
      border: 1px solid rgba(90, 80, 68, .18);
      font-size: 14px;
    }}
    @media (max-width: 640px) {{
      .reader {{ padding: 12px 8px 28px; }}
      .spread {{ gap: 14px; }}
      .book-page {{ aspect-ratio: 3 / 4; }}
      .page-inner {{ padding: 24px 22px; }}
      h1 {{ font-size: 31px; }}
      h2 {{ font-size: 25px; }}
      .subtitle, .lead, p, li {{ font-size: 16px; }}
      blockquote {{ font-size: 18px; }}
      .controls {{ grid-template-columns: 46px 1fr 46px; gap: 8px; }}
      button {{ width: 46px; }}
    }}
  </style>
</head>
<body>
  <main class="reader">
    <div class="spread" id="spread">{pages}</div>
  </main>
</body>
</html>
"""


def set_cell_shading(cell, fill: str):
    tc_pr = cell._tc.get_or_add_tcPr()
    shd = OxmlElement("w:shd")
    shd.set(qn("w:fill"), fill)
    tc_pr.append(shd)


def set_run_font(run, size=None, bold=None, color=None):
    run.font.name = "PingFang SC"
    run._element.rPr.rFonts.set(qn("w:eastAsia"), "PingFang SC")
    if size:
        run.font.size = Pt(size)
    if bold is not None:
        run.bold = bold
    if color:
        run.font.color.rgb = RGBColor.from_string(color)


def add_paragraph(doc: Document, text: str, style=None, size=11, color="1F2933", bold=False, align=None):
    p = doc.add_paragraph(style=style)
    if align is not None:
        p.alignment = align
    p.paragraph_format.space_after = Pt(8)
    p.paragraph_format.line_spacing = 1.35
    run = p.add_run(text)
    set_run_font(run, size=size, bold=bold, color=color)
    return p


def render_docx(path: Path, cover_path: Path, diagram_path: Path):
    doc = Document()
    section = doc.sections[0]
    section.top_margin = Cm(1.8)
    section.bottom_margin = Cm(1.8)
    section.left_margin = Cm(1.9)
    section.right_margin = Cm(1.9)

    styles = doc.styles
    styles["Normal"].font.name = "PingFang SC"
    styles["Normal"]._element.rPr.rFonts.set(qn("w:eastAsia"), "PingFang SC")
    styles["Normal"].font.size = Pt(11)

    title_p = doc.add_paragraph()
    title_p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    title_p.paragraph_format.space_after = Pt(8)
    r = title_p.add_run(TITLE)
    set_run_font(r, size=24, bold=True, color="151A1E")

    sub_p = doc.add_paragraph()
    sub_p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    sub_p.paragraph_format.space_after = Pt(10)
    r = sub_p.add_run(SUBTITLE)
    set_run_font(r, size=12, color="69727D")

    doc.add_picture(str(cover_path), width=Inches(6.3))
    doc.paragraphs[-1].alignment = WD_ALIGN_PARAGRAPH.CENTER

    for idx, block in enumerate(ARTICLE):
        if idx == 11:
            doc.add_picture(str(diagram_path), width=Inches(6.3))
            doc.paragraphs[-1].alignment = WD_ALIGN_PARAGRAPH.CENTER
        if block["type"] == "lead":
            add_paragraph(doc, block["text"], size=12, color="22272E")
        elif block["type"] == "p":
            add_paragraph(doc, block["text"], size=11, color="1F2933")
        elif block["type"] == "h2":
            p = doc.add_paragraph()
            p.paragraph_format.space_before = Pt(16)
            p.paragraph_format.space_after = Pt(8)
            r = p.add_run(block["text"])
            set_run_font(r, size=15, bold=True, color="0F3F3A")
        elif block["type"] == "pull":
            table = doc.add_table(rows=1, cols=1)
            cell = table.cell(0, 0)
            set_cell_shading(cell, "FFF4E5")
            p = cell.paragraphs[0]
            p.paragraph_format.space_after = Pt(0)
            r = p.add_run(block["text"])
            set_run_font(r, size=12, bold=True, color="51380B")
            doc.add_paragraph()
        elif block["type"] == "list":
            for item in block["items"]:
                p = doc.add_paragraph(style="List Bullet")
                p.paragraph_format.space_after = Pt(5)
                r = p.add_run(item)
                set_run_font(r, size=11, color="1F2933")

    doc.save(path)


def main():
    cover = OUT / "cover_horizontal_1200x675.png"
    cover_xhs = OUT / "cover_xhs_1080x1440.png"
    diagram = OUT / "article_diagram_task_chain.png"
    create_cover(cover, (1200, 675), xhs=False)
    create_cover(cover_xhs, (1080, 1440), xhs=True)
    create_diagram(diagram)

    md = OUT / "ai_builder_article.md"
    md.write_text(render_markdown(), encoding="utf-8")

    html_path = OUT / "ai_builder_article_ebook.html"
    html_path.write_text(render_html(cover_xhs.name, diagram.name), encoding="utf-8")

    docx_path = OUT / "AI产品经理必须先成为AI_Builder_文章版.docx"
    render_docx(docx_path, cover, diagram)

    xhs_path = OUT / "xiaohongshu_caption.md"
    xhs_path.write_text(XHS_CAPTION, encoding="utf-8")

    print("Generated:")
    for path in [md, html_path, docx_path, cover, cover_xhs, diagram, xhs_path]:
        print(path)


if __name__ == "__main__":
    main()

#!/usr/bin/env python3
"""把 15 个常驻样式表合并为 bundle-a/b/c.css，并把 index.html 的 15 条 link 改成 3 条。

设计原则：
1. 严格保持原始加载顺序（styles → theme → tuned → ... → dict-pop），层叠结果与改动前完全一致。
2. 只做安全压缩：去注释、折叠空白、去块尾分号；字符串与引号内容原样保留。
3. 合并前后做规则数校验，数量不一致就报错退出，绝不写入可疑产物。
4. 幂等：index.html 已经是 3 条 bundle 链接时只重建样式包，不重复改写 HTML。
"""

import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
VERSION = "20261216a"

GROUPS = [
    ("bundle-a.css", ["styles.css", "theme.css"]),
    ("bundle-b.css", ["tuned.css", "news.css", "mock-exam.css", "vocab-quiz.css", "picker.css"]),
    ("bundle-c.css", [
        "overlay.css", "perf.css", "visual.css", "dash-home.css",
        "intel.css", "cloud.css", "admin.css", "dict-pop.css",
    ]),
]

ALL = [name for _, files in GROUPS for name in files]


def minify(css: str) -> str:
    out, i, n, quote = [], 0, len(css), None
    while i < n:
        ch = css[i]
        if quote:
            out.append(ch)
            if ch == "\\" and i + 1 < n:
                out.append(css[i + 1])
                i += 2
                continue
            if ch == quote:
                quote = None
            i += 1
            continue
        if ch in "\"'":
            quote = ch
            out.append(ch)
            i += 1
            continue
        if ch == "/" and i + 1 < n and css[i + 1] == "*":
            end = css.find("*/", i + 2)
            i = n if end < 0 else end + 2
            continue
        if ch in " \t\r\n":
            j = i
            while j < n and css[j] in " \t\r\n":
                j += 1
            prev = out[-1] if out else ""
            nxt = css[j] if j < n else ""
            keep = not (prev in "{};,:" or nxt in "{};," or prev == "" or nxt == "")
            out.append(" " if keep else "")
            i = j
            continue
        out.append(ch)
        i += 1
    return re.sub(r";}", "}", "".join(out))


def rule_fingerprints(css: str):
    css = re.sub(r"/\*.*?\*/", "", css, flags=re.S)
    return [re.sub(r"\s+", "", x) for x in re.findall(r"[^{};]+", css) if re.sub(r"\s+", "", x)]


def main() -> int:
    sources = []
    for name in ALL:
        path = ROOT / name
        if not path.exists():
            print(f"缺少源文件 {name}，终止")
            return 1
        sources.append(path.read_text(encoding="utf-8", errors="replace").lstrip("\ufeff"))

    before = rule_fingerprints("".join(sources))
    built = {}
    for out_name, files in GROUPS:
        body = "".join(minify(ROOT.joinpath(f).read_text(encoding="utf-8", errors="replace").lstrip("\ufeff")) for f in files)
        built[out_name] = body

    after = rule_fingerprints("".join(built.values()))
    if len(before) != len(after) or sorted(before) != sorted(after):
        print(f"校验失败：合并前 {len(before)} 条规则，合并后 {len(after)} 条，已放弃写入")
        return 1
    if "".join(built.values()).count("{") != "".join(built.values()).count("}"):
        print("校验失败：花括号不配对，已放弃写入")
        return 1

    for out_name, body in built.items():
        (ROOT / out_name).write_text(body, encoding="utf-8")
        print(f"写入 {out_name}  {len(body.encode()):,} 字节")

    index_path = ROOT / "index.html"
    html = index_path.read_text(encoding="utf-8")
    if "bundle-a.css" in html:
        print("index.html 已引用 bundle，跳过改写")
        return 0

    pattern = re.compile(
        r'<link rel="stylesheet" href="styles\.css[^"]*">.*?<link rel="stylesheet" href="dict-pop\.css[^"]*">',
        re.S,
    )
    replacement = "".join(f'<link rel="stylesheet" href="{name}?v={VERSION}">' for name, _ in GROUPS)
    new_html, count = pattern.subn(replacement, html, count=1)
    if count != 1:
        print("index.html 中未找到预期的 15 条 link，跳过改写（请人工检查）")
        return 1

    index_path.write_text(new_html, encoding="utf-8")
    print(f"index.html 已改写：{len(html.encode()):,} → {len(new_html.encode()):,} 字节")
    return 0


if __name__ == "__main__":
    sys.exit(main())

"""Create a portable static game package without tests, saves or development tools."""
from pathlib import Path
import hashlib
import json
import shutil
import zipfile

ROOT = Path(__file__).resolve().parent.parent
OUTPUT = ROOT / "release" / "Minecraft Rebuilt"
OUTPUT.mkdir(parents=True, exist_ok=True)
for name in ("src", "assets", "textures"):
    shutil.copytree(ROOT / name, OUTPUT / name, dirs_exist_ok=True)
vendor = OUTPUT / "vendor"
vendor.mkdir(exist_ok=True)
for name in ("three.module.js", "three.core.js"):
    shutil.copy2(ROOT / "node_modules" / "three" / "build" / name, vendor / name)
shutil.copy2(ROOT / "node_modules" / "three" / "LICENSE", vendor / "THREE-LICENSE.txt")
(OUTPUT / "index.html").write_text(
    (ROOT / "index.html").read_text().replace(
        "./node_modules/three/build/three.module.js", "./vendor/three.module.js"
    )
)
(OUTPUT / "start-server.py").write_text('''from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from pathlib import Path
import argparse
import functools
import webbrowser

parser = argparse.ArgumentParser(description="Play Minecraft Rebuilt locally")
parser.add_argument("--port", type=int, default=4173)
parser.add_argument("--no-browser", action="store_true")
args = parser.parse_args()
root = Path(__file__).resolve().parent
handler = functools.partial(SimpleHTTPRequestHandler, directory=str(root))
try:
    server = ThreadingHTTPServer(("127.0.0.1", args.port), handler)
except OSError as error:
    print("Could not start the game:", error)
    print("Close another copy of the game, or choose another port with --port.")
    raise SystemExit(1)
url = "http://localhost:%s/" % args.port
print("Minecraft Rebuilt:", url, flush=True)
print("Keep this window open while playing. Ctrl+C stops the game.", flush=True)
if not args.no_browser:
    webbrowser.open(url)
try:
    server.serve_forever()
except KeyboardInterrupt:
    pass
finally:
    server.server_close()
''')
(OUTPUT / "Play.command").write_text('''#!/bin/sh
cd "$(dirname "$0")" || exit 1
if ! command -v python3 >/dev/null 2>&1; then
  echo "Python 3 is required. Install Python 3, then open Play.command again."
  read -r answer
  exit 1
fi
python3 start-server.py
''')
(OUTPUT / "Play.command").chmod(0o755)
(OUTPUT / "Play Windows.bat").write_text('''@echo off
cd /d "%~dp0"
py -3 start-server.py
if errorlevel 1 pause
''')
(OUTPUT / "How to Play.md").write_text('''# Minecraft Rebuilt

## 启动

需要桌面浏览器和 Python 3。推荐用 Chrome 游玩。

- Mac：打开 `Play.command`。如果系统不允许直接打开，可在终端进入此文件夹运行 `python3 start-server.py`。
- Windows：打开 `Play Windows.bat`；需安装 Python 3 并提供 `py` 启动器。也可在此文件夹运行 `python start-server.py`。
- Linux：在此文件夹运行 `python3 start-server.py`。

启动器打开 `http://localhost:4173/`。保留服务器窗口，关闭时按 Ctrl+C。
如果打开的是其他浏览器，把此网址复制到 Chrome 即可。
不能直接双击 index.html 启动模块游戏。

## 分享

把完整的 `Minecraft-Rebuilt.zip` 发给朋友，对方解压后按上面的方法启动。
每个人目前各自单人游玩；没有多人联机，菜单中的联机入口不会建立服务器。
压缩包不包含你的个人世界存档。

也可以把本文件夹的静态内容上传到静态网站托管平台，保留所有目录结构，通过 HTTPS 分享链接。
这是部署方法，项目尚未替你发布到互联网。Python 启动器只监听本机，不能作为局域网联机服务器。

## 常用操作

W/A/S/D 移动，鼠标转向，空格跳跃，Ctrl 疾跑，Shift 潜行。
左键挖掘/攻击，右键使用/放置，E 打开/关闭背包，Esc 暂停。
滚轮或 1–9 切换快捷栏，Q 丢弃物品，F 切换副手。

世界保存在本机浏览器。每次使用同一浏览器和网址；清除该网站数据会清除存档。

## 当前范围

已有主世界、下界、末地、资源与合成路线、末影龙战斗、击败后的出口、结束字幕和返回主世界。
通关控制器、保存/恢复及多项交互通过测试；完整新世界生存通关尚未完成实机验证。
这是独立实现的开发版本，仍有原版差异。红石、完整附魔/药水、更多结构与生物等系统未完整实现。
''')
manifest = {
    str(path.relative_to(OUTPUT)): hashlib.sha256(path.read_bytes()).hexdigest()
    for path in sorted(OUTPUT.rglob("*")) if path.is_file()
    and path.name != "package-manifest.json"
}
(OUTPUT / "package-manifest.json").write_text(json.dumps(manifest, indent=2))
archive = ROOT / "release" / "Minecraft-Rebuilt.zip"
with zipfile.ZipFile(archive, "w", zipfile.ZIP_DEFLATED, compresslevel=6) as bundle:
    for path in sorted(OUTPUT.rglob("*")):
        if path.is_file():
            bundle.write(path, str(Path("Minecraft Rebuilt") / path.relative_to(OUTPUT)))
print(json.dumps({"archive": str(archive), "bytes": archive.stat().st_size,
                  "files": len(manifest) + 1}, indent=2))

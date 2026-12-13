#!/bin/sh
# 全部检查：构建 → 截图 → 功能 → 日历核对（月/周格子、重复规则 ⇄ 苹果日历、中文识别、放假调休 ⇄ 国务院通知）
set -e
cd "$(dirname "$0")/.."
node build.js
node test/func.js
node test/shots.js
node test/calcheck.js
TZ=Asia/Shanghai python3 test/calcheck.py

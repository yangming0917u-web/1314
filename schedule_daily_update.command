#!/bin/zsh
set -e
ROOT="/Users/xu/Documents/ChatGPT/个人智能体"
PLIST="$ROOT/launchd/com.personal.github-workbench.daily.plist"
TARGET="$HOME/Library/LaunchAgents/com.personal.github-workbench.daily.plist"
mkdir -p "$HOME/Library/LaunchAgents"
cp "$PLIST" "$TARGET"
launchctl bootout "gui/$(id -u)" "$TARGET" 2>/dev/null || true
launchctl bootstrap "gui/$(id -u)" "$TARGET"
launchctl kickstart -k "gui/$(id -u)/com.personal.github-workbench.daily"
echo "每日更新已安排在每天 08:00 执行。"
echo "配置文件：$TARGET"

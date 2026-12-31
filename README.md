# GitHub 中文更新工作台

一个无需构建工具的中文 GitHub 更新仪表盘。双击 `index.html` 即可使用。

## 已实现功能

- 添加、移除和管理 GitHub 公开仓库
- 读取仓库概览、最近提交、Release 和公开 Issue
- 按最近时间汇总动态
- 每天首次打开时自动刷新
- 手动刷新与失败提示
- 使用浏览器 `localStorage` 保存关注列表和上次数据
- 导出关注清单，交给每日脚本使用
- 载入 `daily_snapshot.json`，查看页面关闭期间生成的结果
- 响应式布局，适合电脑和手机浏览器

## 使用方式

1. 打开 `index.html`
2. 点击“添加仓库”
3. 输入 `owner/repository`，例如 `openai/openai-cookbook`
4. 工作台会读取 GitHub 公共 API 并展示结果

当前版本通过浏览器直接访问 GitHub 公共 API。每天首次打开页面时会检查日期并自动刷新，页面持续打开时也会在日期变化后自动同步。页面关闭期间不会在后台运行定时任务。若要在页面关闭时也每天生成快照，可以进一步接入 GitHub Actions 或一个定时运行的后端服务。

## 页面关闭时的每日快照

项目里已经附带 `daily_update.py`、`watchlist.json` 和 `launchd/com.personal.github-workbench.daily.plist`。

1. 编辑 `watchlist.json`，在 `repos` 数组里填写仓库，例如 `openai/openai-cookbook`
2. 先运行 `python3 daily_update.py` 检查是否可以成功读取
3. 运行 `schedule_daily_update.command`，安装每天 08:00 执行的 macOS 定时任务
4. 之后把生成的 `daily_snapshot.json` 拖进工作台的“载入快照”按钮

工作台里的“导出关注清单”可以生成同样格式的 `watchlist.json`。定时脚本支持 `GITHUB_TOKEN` 环境变量来提高 GitHub API 的访问额度，令牌只在当前进程内使用，不会写入文件。

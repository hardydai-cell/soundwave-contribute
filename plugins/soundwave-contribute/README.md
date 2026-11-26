# 第一次给声波档案投稿

在 Codex 里选「声波档案投稿」，贴一条节目链接。如果已经连过本人的 SkillFlow 账号，插件会直接加入项目。第一次使用请在 SkillFlow 官方页面确认本人身份，再回原对话继续。

提示缺少 SkillFlow 工具时，在本说明所在目录运行 `node setup.mjs --install`。它从声波档案所在服务公布的地址获取官方安装器。已经有正式版时直接复用。运行环境为 Node.js 22 或更新版本，排版工具需要 Python 3.9 或更新版本。

网页验收可通过 Codex 的浏览器完成。如果已有 Python Playwright 和 Chromium，也可执行 `python tools/verify_site.py --submission 作品号 --search 节目名称`，逐项检查网站上的原节目行、两种屏幕宽度下的阅读按钮及贡献者署名。报告中的文件路径用于核对，同读者分享时请用活动主页的入口，它会生成当时有效的阅读链接。

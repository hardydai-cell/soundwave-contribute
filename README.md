# 声波档案投稿

把一期 AI 播客或演讲的链接贴给 Codex，它会用**你自己的 SkillFlow 账号**做稿，交到[声波档案网站](https://collab.skillflow.run/projects/117872416168846336?tab=home)。读者可以点开「完整逐字稿」和「深度图文」，看到是谁做的。

## 怎么装

准备能使用插件的 Codex 和 Node.js 22 或更新版本。在 Windows PowerShell、macOS 或 Linux 终端执行：

```shell
codex plugin marketplace add hardydai-cell/soundwave-contribute
codex plugin add soundwave-contribute@soundwave
```

重新打开 Codex 对话，选「声波档案投稿」，贴节目链接。也可以把仓库链接发给自己的 Codex，说「帮我安装这个插件，检查 Node 和 SkillFlow 官方协作工具，然后帮我投稿」。

**第一次使用 SkillFlow**，插件需要你电脑上的正式版 SkillFlow 协作工具。已有兼容工具会直接复用。缺少时可以让 Codex 在已安装插件的根目录运行下面的命令。也可以下载本仓库，从仓库根目录运行 `node plugins/soundwave-contribute/setup.mjs --install`。安装程序从项目官方公布的地址获取。

```shell
node setup.mjs --install
```

第一次投稿时，用自己的账号打开 SkillFlow 授权页确认。插件会加入声波档案并读取最新要求，然后才开始做稿。无需找创建者拿密钥。电脑上已配好本人账号时会自动复用。退出或换号后以新账号重新加入。

## 投稿时会看到什么

看板会依次显示授权、制作、收稿和网站可读。贴同一链接可以接着上次的进度。如果遇到断网，请让 Codex 检查原投稿的回执。服务器还没收到稿，或页面还没显示时，看板会停在实际做到的一步。

项目支持双稿、只交逐字稿、为已有逐字稿补深度图文。制作质量与节目收录条件以项目当轮同步的共享说明为准。需要逐字稿排版时使用 Python 3.9 或更新版本。配图或转写可用 Codex 自带能力或已开通的服务，使用付费服务按本人设置执行。

插件可以在支持 MCP Apps 的客户端内显示看板，也提供只在本机可访问的浏览器看板。浏览器看板可复制投稿指令到 Codex。临时文件用于恢复制作，只有进入声波档案项目的正式投稿才能出现在网站。平台已收稿后，继续核对桌面和手机阅读页及署名。

## 开发与检查

插件没有第三方 npm 依赖。运行 `node --test` 检查首次授权、加入失败、项目范围、交稿参数和插件对话协议。接口与看板在 `plugins/soundwave-contribute` 下。现行制作规则由 SkillFlow 项目下发。

装有 Python Playwright 和 Chromium 的开发者还可以运行 `python test/test_reader.py`。这项检查会打开和关闭图片放大窗口，验证插件能区分正文坏图和还没打开的空窗口。

有 Python Playwright 和 Chromium 时，可在插件目录执行 `python tools/verify_site.py --submission <作品号> --search <节目名称或嘉宾>`。它用未登录的浏览器从公开目录点开正文，检查署名、手机和桌面阅读效果；不需要投稿人的密码。版本 0.1.3，2026 年 11 月 26 日。

# 「快速打开」功能交接（给 feature-quick-open 线程）

## 项目

Side Pocket，Chrome 侧边栏扩展（Manifest V3）。本线程在独立 worktree，分支 `feature-quick-open`，基于 `tab-groups`（0.13 开发版，含标签组和 AI 整理）。先读 README.md 和 CLAUDE.md：原生 JS 无框架、`i18n.js` 中英文文案键必须一致、单测 `npm test`、e2e `npm run test:e2e`（约 3 分钟）。界面风格看 `sidepanel.css` 和 `sidepanel.html`。

**注意**：主目录 `/Users/rongshi/Code/side-pocket` 里 ego 浏览器正加载着 `tab-groups` 的扩展在做验证，不要碰主目录。本 worktree 想在真实浏览器看效果时，不要用 manifest 里那个 `key` 装进同一个 ego 配置，会和主目录那份冲突；用 e2e 或临时去掉 key。

## 需求

做一个「快速打开」聚焦框，灵感来自 Arc 浏览器的 Command Bar，参考截图 `design/ref-arc-command-bar.png`。用户按快捷键后弹出一个输入框，输入时混合列出：

1. 当前已打开的标签（所有窗口），回车切过去。
2. 直接用默认搜索引擎搜索输入的词。
3. 历史记录（第二阶段，见下）。

## 已和用户确认的边界

- **快捷键不是 Cmd+T。** Chrome 保留了 Cmd+T，扩展绑不上。默认 Cmd+Shift+K（Windows 为 Ctrl+Shift+K），用户可在 chrome://extensions/shortcuts 改。原型里要体现这一点（如底部一行小字）。
- **第一版是独立小窗口，不往网页里注入脚本。** 用 `chrome.windows.create({ type: 'popup' })` 开扩展自己的页面，居中、小尺寸、无地址栏。不加 `scripting` / `activeTab`。代价是它是系统窗口不是页面内浮层，用户接受。
- **第一版只做已开标签 + 搜索引擎，不做历史记录。** 历史需要 `history` 权限，安装警告是「读取和更改您的浏览记录」，用户未决定。原型里可画出历史区但标「第二阶段」。
- 搜索引擎用 `chrome.search.query`（权限 `search`，无警告）。
- 不动侧栏列表、不动书签，除 `search` 外不加权限。

## 第一步：HTML 原型（用户已批准，直接做）

在 `design/quick-open.html` 做单文件原型，纯静态，假数据，不依赖 Chrome API。要能看出：

- 窗口尺寸和形态：参考 Arc，约 640 宽，顶部输入框，下面结果列表，圆角带阴影。要能切换「浮在浅色网页上」和「浮在深色网页上」的背景来看效果。
- 输入时的结果分区：「切换到标签」在前（favicon、标题、域名，右侧 Switch to Tab 式提示），「搜索」项（搜索引擎图标和「搜索 xxx」），一个灰掉的「历史记录（第二阶段）」区示意。
- 键盘交互：上下键移动高亮、回车执行、Esc 关闭、Tab 在分区间跳。用 JS 模拟，让用户能实际按键感受。
- 空输入时显示什么（建议：最近用过的几个标签）。
- 中英文两套文案可切换。
- 深浅两个主题（跟系统）。

做完后用 `html_preview` + `html_render` 展示，并列出你做的取舍和几个要用户定的问题（如：空输入列什么、结果最多几条、是否显示标签所在的窗口 / 组、搜索项在顶部还是底部）。等用户反馈迭代，原型定稿后再列扩展实现方案。

## 第二步（原型定稿后，先列方案等批准再做）

实现要点供规划：`manifest.json` 加 `commands` 和 `search` 权限；`background.js` 监听命令，开或聚焦 popup 窗口（同时只一个，记窗口 id，关闭时清掉）；新页面 `quick-open.html/js/css`；`chrome.tabs.query({})` 读所有窗口标签做模糊匹配（标题和网址，中文按子串，英文忽略大小写）；回车切标签要 `chrome.windows.update(focused)` 加 `chrome.tabs.update(active)` 再关自己；失焦自动关闭；e2e 覆盖开窗、搜索、切标签、搜索引擎、Esc；i18n 两种语言；README 和 PRIVACY 补一节。

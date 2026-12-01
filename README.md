# Side Pocket

**English** · Tabs, pinned sites and bookmarks in Chrome's side panel. Pinned and saved sites live in your Chrome bookmarks, so they survive uninstalling. Click a pinned site to jump to its tab instead of opening a duplicate. See the pages open on your other computers. Interface in English and Chinese; font, weight and text size are adjustable. Privacy: [PRIVACY.md](PRIVACY.md).

---

放在 Chrome 侧边栏里的标签和收藏管理。

- **置顶 / 收藏**：常用网站放在最上面，支持文件夹、颜色、拖拽排序。数据存在 Chrome 书签的「其他书签 / Side Pocket」里，卸载插件也不丢，重装后自动找回。
- **这个窗口**：显示当前窗口的标签和 Chrome 原生标签组，顺序和标签栏一致。可以切换、关闭或拖动标签，也可以折叠、重命名、改色和解散标签组。
- **一键整理**：点「这个窗口」右边的魔棒，把标签整理成 Chrome 原生标签组。不填 API Key 时按网站分组，同一个网站开了 2 个以上就成一组，不联网。在设置里填自己的 OpenAI 兼容接口和 API Key 后，同一个网站开了 5 个以上的直接成组，其余标签交给模型按类别归类（AI、开发、文档、办公、社区、视频、新闻、购物、出行、金融、设计、学习、生活），找不到同伴的留在组外，不会硬凑「其他」组。新分出来的组默认折叠，只展开你正在看的那个。整理后可以撤销，直到下一次整理或你手动动过这些标签为止（关掉浏览器就不能撤销了）。有零散标签需要模型归类时，每次整理向你的服务商发一次请求，费用算在你自己的账户上；全部标签都在本机按网站归完组时不发请求。一次最多把 150 个零散标签发给模型。
- **一个置顶对应一个标签**：点置顶或收藏，已经开着就切过去，没开才新开；这个标签之后跳到别的网址也还算它的。
- **其他电脑**：你另一台电脑上开着的网页，点一下在这台电脑接着看。可以在设置里关掉上传。
- **搜索**：同时搜标签、收藏和其他电脑的网页。
- **删除可以撤销**：删掉置顶、收藏或文件夹后几秒内可以点「撤销」放回原位。
- **外观可调**：设置里可以选这台电脑已安装的任意字体，调普通文字和强调文字的粗细、字号。
- **中文 / English**：默认跟随浏览器语言，也可以在设置里指定。

默认快捷键 `Command+Shift+Y`（Windows / Linux 是 `Ctrl+Shift+Y`），可以在设置里改。

## 本地安装

1. 打开 `chrome://extensions`，打开右上角「开发者模式」。
2. 点「加载已解压的扩展程序」，选这个目录。

需要 Chrome 116 或更新的版本。

## 文件

| 文件 | 作用 |
|---|---|
| `sidepanel.html` / `.css` / `.js` | 侧栏界面 |
| `background.js` | 后台：改书签、上传本机清单、升级清理、整理和撤销标签组 |
| `model.js` | 置顶和收藏的树形模型 |
| `bookmarks.js` | 书签和侧栏节点之间的换算，删除后撤销 |
| `claims.js` | 置顶 / 收藏和标签的对应关系 |
| `devices.js` | 「其他电脑」的清单格式 |
| `legacy.js` | 0.9.x 及以前的旧数据清理 |
| `organize.js` | 整理标签：按网站本地分组、发给模型的请求格式、结果校验和查重 |
| `i18n.js` | 界面文字（中文、英文）。加新文案时两种语言都要写，`tests/i18n.test.js` 会检查两边的键是否一致 |
| `_locales/` | 插件描述和工具栏提示的中英文（由 Chrome 读取，商店页面也用它） |

`model.js`、`claims.js`、`devices.js`、`legacy.js`、`organize.js`、`i18n.js` 不依赖 Chrome，可以直接在 node 里测。

## 测试

```sh
npm install
npm test            # 单元测试
npx playwright install chromium
npm run test:e2e    # 端到端测试：用真实 Chromium 加载插件，大约 5 分钟
```

## 打包上架

```sh
npm run pack
```

生成 `dist/side-pocket-<版本号>.zip`，只包含插件运行需要的文件，可以直接上传到 Chrome 应用商店。

`manifest.json` 里的 `key` 只在本地开发时用来固定插件 id，打包时会自动去掉（商店不接受带 `key` 的包）。商店版的插件 id 和本地开发版不一样，所以两者的同步数据（其他电脑的清单、文件夹颜色）互不相通；置顶和收藏在书签里，两边看到的是同一份。

## 一键整理用哪个模型

整理要等多久、分得好不好，主要取决于你填的模型，和插件本身关系不大：本机按网站分组那一步不到一秒，其余时间都在等模型回答。等待超过 15 秒时侧栏会提示并可以取消。

2026 年 12 月用两个真实窗口（51 个和 34 个标签）各跑 3 次的结果，红线满分 66：

| 模型 | 红线通过 | 一次耗时 |
|---|---|---|
| DeepSeek v4.1 flash | 66 | 12 到 45 秒 |
| GPT-6 luna | 65 | 8 到 19 秒 |
| Claude Haiku 5.5 | 64 | 8 到 12 秒 |
| Gemini 3.5 flash lite | 63 | 1 到 3 秒 |
| Gemma 4 31b | 61 | 2 到 7 秒 |
| MiniMax M3.1 flash | 56 | 1 到 12 秒 |
| gpt-4o-mini | 34 | 2 到 14 秒 |

想快选 Gemini flash lite，想稳选 DeepSeek 或 GPT-6 luna。不建议用 gpt-4o-mini 这一代的旧模型，它不遵守分类规则。GLM 5.3 flash 偶尔返回格式错误，Qwen 3.8 flash 经常超过一分半钟。接口地址和模型名都不填时，默认用 DeepSeek 的 `https://api.deepseek.com` 和 `deepseek-flash`。填了别家的地址就要同时填那家的模型名。复测方法见 `docs/eval/bench.mjs`。

## 书签里的文件夹名

置顶存在「Side Pocket」下的一个子文件夹里：中文界面建的叫「置顶」，英文界面建的叫「Pinned」。两个名字都认，已有的不会被改名。请不要在 Side Pocket 顶层另建叫这两个名字的文件夹，它会被当成置顶。

## 数据和隐私

置顶和收藏存在 Chrome 书签里。「其他电脑」通过 Chrome 同步共享开着的网页清单，可以在设置里关闭。

一键整理不填 API Key 时只在本机按网站分组，不联网。填了 Key 后，点整理时没能按网站归组的标签的标题、裁掉查询参数与片段的网址和所属网站，连同已分好的组（本机按网站分的和你自己建的）的组名、颜色和成员编号，会直接发给你指定的服务商。本机按网站分的组如果是不认识的网站，还会附上最多 6 个成员标题用来起组名。收藏文件夹名不发送，只在本机用来给同名的组配色。API Key 只保存在这台电脑上。详见 [PRIVACY.md](PRIVACY.md)。

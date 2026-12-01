# Side Pocket 商店文案与表单草稿

状态：文字准备完成，提交前须与 DEV_HANDOFF.md 的修正结果一致。
基准：2026-11-29，tab-groups 分支 / 0.13.0。没有上传或提交。0.13.0 新增可选的 AI 整理标签页，下文已据此更新。

## 中文详细描述（复制本节正文）

把常用网站、收藏和当前窗口的标签放进 Chrome 侧边栏。

Side Pocket 让你在浏览网页时，随手整理常用网站、切换标签，并查看其他电脑分享的网页清单。

• 常用网站放在手边：置顶网站，按文件夹整理收藏，使用颜色和拖拽排序。
• 回到正在使用的标签：在同一窗口里，点击已经关联标签的置顶或收藏会切回该标签，避免反复新开。
• 管理当前窗口：查看、切换、关闭和调整标签顺序，也可以搜索标签、收藏和其他电脑的网页。显示和操作 Chrome 原生标签组：折叠、重命名、改色、拖拽。
• 一键整理标签：点魔棒把这个窗口的标签分成 Chrome 标签组。不填 Key 时按网站分组，不发任何网络请求；在设置里填入你自己的 OpenAI 兼容接口地址和 API Key 后，零散的标签会按类别归类。可撤销。
• 收藏保存在 Chrome 书签里：置顶和收藏使用「其他书签 / Side Pocket」文件夹。卸载扩展后，这些书签仍可在 Chrome 书签管理器里使用。
• 在另一台电脑接着看：两台电脑安装 Side Pocket，并在 Chrome 中使用同一个 Google 账号开启相关同步，即可查看分享的网页清单。同步有延迟和容量限制，不是完整的会话备份。
• 调整阅读外观：选择本机字体、字号和字重，支持中文与 English，配色随系统明暗模式变化。

关于数据

Side Pocket 没有自建服务器，也没有广告或分析统计。开发者不接收你的书签和网页清单。

「其他电脑」功能默认开启，会把普通窗口中 HTTP/HTTPS 网页的网址和标题，以及设备标识、显示名称和更新时间等信息写入 Chrome 同步存储，并在本机保存上传缓存。不会上传无痕窗口或 Chrome 内部页面。

可在设置中关闭本机网页清单共享。关闭会停止后续上传并触发清单删除；跨设备变化取决于 Chrome 同步，删除失败会重试。该开关不影响 Chrome 自身的书签同步和文件夹颜色同步。

「一键整理」不填 API Key 时只在本机按网站分组。只有你填好 API Key 并点击整理、且有标签没能按网站归组时，这些标签的标题和裁掉查询参数的网址，连同已分好的组的组名和成员编号，才会直接发给你填的服务商，开发者不经手。API Key 只保存在本机。需要模型的整理每次向你的服务商发一次请求，费用由服务商向你收取。

需要 Chrome 116 或更新版本。安装后点击扩展工具栏图标打开侧栏。默认快捷键为 Windows/Linux 的 Ctrl+Shift+Y 或 macOS 的 Command+Shift+Y，可在 Chrome 扩展快捷键设置中调整。

## English detailed description (copy this section)

Keep your everyday sites, bookmarks and current window’s tabs in Chrome’s side panel.

Side Pocket helps you organize saved sites, switch between tabs and pick up pages shared by your other computers while you browse.

• Keep sites close: pin frequently used sites, organize bookmarks in folders, add folder colors and drag items to reorder them.
• Return to an existing tab: within the same window, clicking a pinned or saved site with an associated tab brings you back to that tab instead of opening another one.
• Manage the current window: view, switch, close and reorder tabs. Search tabs, saved sites and pages from other computers. Work with Chrome's native tab groups: collapse, rename, recolor and drag them.
• Organize tabs: click the wand to sort this window's tabs into Chrome tab groups. Without a key, tabs are grouped by site with no network requests. With your own OpenAI-compatible API address and key in Settings, the remaining loose tabs are sorted by category. Undoable.
• Keep your bookmarks: pinned and saved sites live in Chrome bookmarks under Other bookmarks / Side Pocket. They remain available in Chrome’s bookmark manager after you uninstall the extension.
• Continue on another computer: install Side Pocket on both computers and enable the relevant Chrome sync settings with the same Google account to view shared page lists. Sync is subject to delays and storage limits; it is not a complete session backup.
• Adjust the appearance: choose a locally installed font, text size and font weights. Use English or Chinese, with colors that follow your system’s light or dark appearance.

About your data

Side Pocket has no server of its own, advertising or analytics. The developer does not receive your bookmarks or page lists.

The Other computers feature is enabled by default. It writes the addresses and titles of HTTP/HTTPS pages in regular windows, together with a device identifier, display name, update time and related metadata, to Chrome sync storage. An upload cache is also kept locally. Incognito pages and Chrome internal pages are excluded.

You can turn off sharing this computer’s page list in Settings. This stops further uploads and triggers deletion of its shared list; changes on other devices depend on Chrome sync, and failed deletions are retried. This switch does not disable Chrome bookmark sync or folder-color sync.

Without an API key, Organize tabs groups by site on this computer only. Only after you enter an API key and click Organize, and only if some tabs could not be grouped by site, are those tabs' titles and addresses (query strings removed), together with the names and member IDs of groups already formed, sent directly to the provider you chose; the developer never sees them. The key is stored on this computer only. Each organization that needs the model is one request to your provider, billed by them.

Requires Chrome 116 or later. Click the extension’s toolbar icon to open the side panel. The default shortcut is Ctrl+Shift+Y on Windows/Linux or Command+Shift+Y on macOS. You can change it in Chrome’s extension shortcut settings.

## 后台表单：建议类别

用户已确认选择「工具（Tools）」。Side Pocket 的核心用途是浏览器标签与书签管理。

## Single purpose

Side Pocket organizes and provides access to browser tabs and saved sites in Chrome’s side panel, including Chrome tab groups, page lists shared between the user’s own computers through Chrome sync, and an optional feature that sorts the current window's tabs into tab groups using an AI API the user configures.

## Permission justifications

| Permission | Text to paste |
|---|---|
| sidePanel | Displays the extension’s tab and bookmark interface in Chrome’s side panel. |
| bookmarks | Reads and manages pinned sites and saved folders as Chrome bookmarks in the Side Pocket folder, so they remain accessible independently of the extension. |
| storage | Stores local preferences, device identity and upload cache; stores shared page lists, device metadata and folder colors in Chrome sync storage; keeps temporary UI and tab-association state in session storage. |
| tabs | Reads tab URLs and titles to display and search tabs, switch to existing tabs, close and reorder tabs, and build the page list shared with the user’s other computers. |
| tabGroups | Reads and edits Chrome tab groups in the current window: showing them in the side panel, collapsing, renaming, recoloring, moving, and creating groups when the user organizes tabs or undoes that. |
| optional_host_permissions (https://*/*, http://localhost/*, http://127.0.0.1/*) | Optional. Lets the user choose their own OpenAI-compatible API provider for Organize tabs. Side Pocket requests access to the single origin the user typed, only when they save the address, test the connection or organize tabs. No request is made without a user-entered key. HTTP is allowed only for localhost and 127.0.0.1. |
| favicon | Displays website icons next to tabs and saved sites using Chrome’s favicon facility. |
| alarms | Schedules page-list updates and retry attempts, and periodically refreshes the device list’s update time. |
| fontSettings | Reads the list of locally installed fonts so the user can choose the side panel’s font. It does not change Chrome’s font settings. |

## Remote code

No. All executable JavaScript is included in the extension package. The extension does not download or execute remotely hosted code.

## 数据声明填写依据（不是替代后台问题的自动勾选）

- 如实申报网页网址和标题所对应的 Web history / 网络浏览记录，不因为开发者看不到就声称“不处理任何数据”。
- 随机设备标识、用户输入的设备名也会同步；现场逐项阅读后台分类说明，判断相应类别是否适用，不提前声称只需一个勾选。
- 未发现广告、分析统计、支付、认证凭据收集或页面正文读取实现。
- 一键整理会把标签标题和网址发给用户自己选的第三方服务商。数据使用那一栏要如实勾选「向第三方传输用户数据」类的选项，并在说明里写清：仅在用户填入自己的 API Key 并主动点击时发送，接收方由用户指定，开发者不经手。API Key 属于认证信息，但只存本机、不上传给开发者，按后台分类说明判断是否需勾选。
- 根据最终实现确认三项有限使用承诺：不出售/转让至无关用途，不用于与单一用途无关的目的，不用于信贷或贷款判断。
- 隐私政策必须与这些声明一致。公开 URL 尚未建立，不可填写私有仓库链接。

## Reviewer test instructions

No separate Side Pocket account or subscription is required. After installation, open the side panel using the extension’s toolbar icon. Open two ordinary web pages, save or pin one, then click it again to confirm that its associated tab is activated. Use Settings to change language and appearance.

To test Other computers, install the same extension on two Chrome profiles on separate computers, using the same Google account with Chrome sync configured. Open an ordinary HTTP/HTTPS page on one computer and wait for its shared list to appear on the other. The feature excludes Incognito and Chrome internal pages and is subject to Chrome sync delays and quotas. Its sharing switch is in Settings. No developer-provided login credentials are needed.

To test Organize tabs, open Settings, expand "AI settings" and enter any OpenAI-compatible API address, key and model of your own (for example https://api.openai.com/v1). Chrome will ask for permission to that origin. Click "Test connection" to see a reply, then open at least three ordinary web pages in this window and click the wand icon next to "This window"; the tabs are sorted into Chrome tab groups and an undo button appears. To verify the local path, open two or more pages from the same site without a key: they are grouped under the site's name and no request is made. To verify the model path, add a key and open two or three loose pages of one kind (for example two shopping sites): the model sorts them into a category group. The extension does not ship any key and the developer has no server.

## 尚未填写的外部信息

- 隐私政策公开 URL：待建立。
- 联系/支持地址：待确认有效入口。
- 最终版本及最低 Chrome 版本：以开发窗口最终验收为准。

## 官方依据

2026-11-11 核对：
- https://developer.chrome.com/docs/webstore/cws-dashboard-listing
- https://developer.chrome.com/docs/webstore/cws-dashboard-privacy
- https://developer.chrome.com/docs/webstore/prepare

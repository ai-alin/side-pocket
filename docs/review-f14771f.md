# `f14771f` 一键整理代码审查

审查 Side Pocket 的 `tab-groups` 分支提交 `f14771f28beb6defe46a786630d6c490dbdf7176`。以提交的父版本和合并设计第三节为依据，核对整理、撤销、界面、中英文文案及 README、隐私政策和商店文案。 [organize-spec.md:63](./organize-spec.md#L63)

`npm test` 通过 50 项，`npm run test:e2e` 通过 175 项。另用隔离的 Chromium 配置和拦截的模型响应验证退化场景，用 Node 复现域名和结果解析边界。测试未访问真实模型服务。

## 必须改

### 1. 撤销会覆盖整理后的手动排序

整理同站的 A、B、C 和两个散标签 X、Y，随后在 Chrome 手动交换 X、Y 的位置。Chromium 实测，撤销仍可用，执行后会把 Y、X 改回 X、Y。`after` 只校验一部分标签的组 ID，恢复过程却按整理前的顺序重排整个窗口。新打开的标签也会按快照缺省规则排在原有标签之后，用户新放的位置可能被改写。

建议撤销只恢复本次整理确实修改的成员关系和位置，并以当前窗口顺序为基础保留其他改动。如果继续全窗口恢复，至少在执行前检查快照相关区间的后续排序和新标签插入，发现冲突时说明撤销已失效。

位置 [background.js:620](../background.js#L620) · [background.js:630](../background.js#L630) · [background.js:746](../background.js#L746) · [background.js:768](../background.js#L768)

### 2. 一个整理操作可能重开同一个重复标签两次

选「关掉再整理」并挂起模型请求。后台此时已将 `closedOnly` 发布成可撤销记录。同窗口的另一份侧栏可读取该记录，调用撤销并重开标签。模型返回后，原操作又把同一批关闭记录写回新快照，再撤销一次就会重开第二份。通过 Chromium 的扩展消息入口复现了两个新标签 ID 指向同一条已关闭的网址。另一个生命周期缺口是下一次整理未关闭重复标签且模型报错时，旧快照依然可用，与「直到下一次整理」不符。

建议给整理和撤销快照加操作 ID。在开始下一次整理时更新当前操作，等待模型期间保留恢复所需数据，结束时才发布可撤销记录。菜单查询走串行队列并返回操作 ID，撤销按 ID 校验，避免旧菜单或药丸误消费更新的快照。模型请求可以继续在队列外执行。

位置 [background.js:645](../background.js#L645) · [background.js:670](../background.js#L670) · [background.js:717](../background.js#L717) · [background.js:777](../background.js#L777) · [sidepanel.js:2020](../sidepanel.js#L2020)

### 3. 模型能抢走已由本地补入的标签

已有组里有一页 `example.test`，窗口另开一页 `example.test` 和两个异站散标签。本地先把同站新页补入已有组，实际请求只含两个异站标签。若模型返回的 `Dev` 组含同站新页的 ID 和一个合法散标签，`parseResult` 仍接受这两个 ID，因为 `validIds` 来自全部 `before`。该标签同时出现在本地补入和模型新组中。Chromium 实测，后写的 `Dev` 组取得该标签，返回结果却仍报告「补进已有组 1 个」。模型若把同一个 ID 回给同一个已有组，合并数组也会把它计两次。

建议模型可分配的 ID 限定为实际请求的 `rest` 与写入时 `valid` 的交集，本地分组和本地补入各自用 `keep` 校验。合并后再断言每个 ID 只出现在一个分配目标中。

位置 [background.js:668](../background.js#L668) · [background.js:676](../background.js#L676) · [background.js:689](../background.js#L689) · [organize.js:240](../organize.js#L240)

### 4. 整理等待期间新锁定的组仍会被修改

构造一个已有组、一个可按网站补入的标签和两个等待模型的散标签。模型未返回时，从同窗口的另一份面板锁定目标组，再放行模型。Chromium 实测，锁定成功后，整理仍然把新成员写进该组。后台在请求前捕获锁定集合，提交时用的仍是旧集合。重建模式同样会继续处理请求发出后才被锁定的标签。

建议进入写入队列后从 `chrome.storage.session` 重读当前窗口的锁定组，并同时校验来源标签和目标组。重建模式还应校验当前组 ID 与提交给整理时的组 ID，一次用户手动移组应让该标签退出本次写入。若目标已被删除，当前代码会取消该分配并计入未分组，这条兜底可保留。

位置 [background.js:409](../background.js#L409) · [background.js:650](../background.js#L650) · [background.js:673](../background.js#L673) · [background.js:709](../background.js#L709)

### 5. 自动回滚失败时，完整快照被当成只关过重复标签

`applyOrganize` 先存含 `order` 的完整快照，改完原生标签组后才写 `after`。若最后读取标签或写快照失败，代码会尝试回滚。回滚也失败时，保留的完整快照没有 `after`，`undoState` 会放过所有变动检查。注入最终快照保存失败和一次回滚失败后，关闭一个已分组的标签，Chromium 实测菜单查询仍返回可撤销，执行后还报告已恢复。

建议区分「只关闭重复标签」「原生组写入中／恢复失败」「已写入并记录结果」三个状态。中间状态需要按写入进度恢复或按单独的规则验证恢复，避免被当成已完成的正常撤销。也应覆盖自动回滚成功但清除旧快照失败的路径。

位置 [background.js:717](../background.js#L717) · [background.js:746](../background.js#L746) · [background.js:750](../background.js#L750) · [background.js:768](../background.js#L768)

### 6. 纯本地整理被无效 API 地址挡住

没填 Key，在设置里输入 `http://remote.test/v1`，按回车后关闭设置。Chrome 里已有同网站的三页，点魔棒仍显示「整理失败：接口需要用 HTTPS」，三页保持组外。Chromium 实测，设置的校验失败后输入框仍保留该值，`organizeTabs` 在判断 `useModel` 前又校验了一次。已配置 Key 时，右键「按网站整理（不用 AI）」也走这段代码。空地址会取 `DEFAULT_BASE`，本身可以正常工作。后台的 `config = null` 则有短路保护。

建议将地址读取、规范化、权限请求和等待配置写入都放进 `useModel` 分支，纯本地请求省略 `base`。

位置 [sidepanel.js:1862](../sidepanel.js#L1862) · [sidepanel.js:1963](../sidepanel.js#L1963) · [sidepanel.js:2029](../sidepanel.js#L2029) · [background.js:645](../background.js#L645) · [background.js:670](../background.js#L670)

### 7. 等待模型时关闭标签，三页网站组会退化成单页组

打开同站 A、B、C 和两页异站散标签，让模型等待期间关闭 A、B，再返回空分组。Chromium 实测，C 仍被单独建成一个网站组。`groupBySite` 在请求前判断满三页，提交时只要过滤后还有一页就创建。两页站点组也会沿同一路径写入。

建议在应用前重新核对本地组仍然满足同网站最小成员数。若允许模型补入，分别校验原网站成员和模型补入成员，不能拿异站补入凑够网站组阈值。另需对齐模型提示和设计：提示当前允许模型以两页同网站自建网站组，设计要求三页。

位置 [organize.js:119](../organize.js#L119) · [organize.js:185](../organize.js#L185) · [background.js:668](../background.js#L668) · [background.js:692](../background.js#L692) · [organize-spec.md:65](./organize-spec.md#L65)

### 8. 两处数量门槛挡住合法的单页补入

窗口中只剩一个单成员组和一个同站散标签时，前后台的「总数至少 3」拦截了本可完成的本地补入。另一个例子是三页已在本地组成产品组，只剩一页不同域名、但属于同产品的散标签，且已配置 Key。模型可把这一页补进产品组，实际却因 `rest.length < 2` 完全不调用。Chromium 验证了两个分支。

建议将最小数用于判定能否新建相应类型的组。若已有可补目标，一个散标签即可尝试补入。没有可补目标时，两页散标签仍应可创建类别组。

位置 [sidepanel.js:1879](../sidepanel.js#L1879) · [sidepanel.js:1939](../sidepanel.js#L1939) · [background.js:655](../background.js#L655) · [background.js:670](../background.js#L670) · [organize-spec.md:15](./organize-spec.md#L15)

### 9. 同名组靠标题匹配会把模型补入送错组

已有用户组「GitHub」由多个站点混合组成，GitHub 页未占多数。此时三页散落的 GitHub 页会另外建出一个同名本地组。模型返回 ` github ` 来补入已有的用户组时，解析固定命中本地组。两组已有组重名时也只能命中列表第一项，多个产品站点共用品牌名时同理，例如 `kimi.com` 和 `moonshot.cn` 都叫 Kimi。大小写和空白匹配本身正常，问题在于显示名不能唯一标识目标。

建议模型对已有组回传 `groupId`，对本地组回传 `site`，只有新组使用 `title`。解析按允许的目标查找，保留原有名称、颜色和成员。若短期保留按名字兼容，遇到多候选时跳过该项。

位置 [organize.js:89](../organize.js#L89) · [organize.js:191](../organize.js#L191) · [organize.js:203](../organize.js#L203) · [organize.js:251](../organize.js#L251)

### 10. 禁用组名可用常见变体绕过，也会挡住已有组补入

Node 实测，模型用 `其 他` 或 `Ｏｔｈｅｒ` 返回两个合法标签时，两组都被创建。当前校验折叠空白、去控制字符并比较小写等值，没统一全角字符和词内空格。反过来，模型向用户本来就叫 `Other` 的组补入一页时也被丢弃，因为禁用名判断发生在查找已有目标之前。禁令约束的是新建通用兜底组。

建议为禁用名比较单独做 NFKC、大小写和词内空白规范化，再在新建分支执行该校验。保留正常的显示名和用户已命名的组。

位置 [organize.js:168](../organize.js#L168) · [organize.js:216](../organize.js#L216) · [organize.js:245](../organize.js#L245) · [organize-spec.md:68](./organize-spec.md#L68)

### 11. 合法的尾点域名会被合并到错误的网站

Node 实测，`https://github.com./x` 的 `siteOf` 得到 `com.`。`https://example.com./y` 也会落到 `com.`，三个不相干的 `.com.` 页面会成一组，而 `github.com` 和 `github.com.` 被拆开。原因是可选的 DNS 尾点进入了 `split('.')` 的分段计算。

建议在特殊主机判断和公共后缀查找前统一去除 DNS 尾点，再加等价网址和跨站不误分的断言。

位置 [organize.js:59](../organize.js#L59) · [organize.js:67](../organize.js#L67) · [organize.js:119](../organize.js#L119)

### 12. 隐私说明漏写发送的组信息，计费文字也不准确

实际请求在散标签之外，还会发送本地组的名称、网站和成员 ID，以及保留模式下已有的 Chrome 组 ID、用户设置的组名、颜色和成员 ID。隐私政策仅列出散标签字段，商店文案范围更窄。收藏文件夹列表确实没有序列化进请求，只参与本地配色。README、隐私政策和商店文案又写成每次整理都产生一次计费请求，实际纯本地、没有散标签或散标签低于当前调用门槛时不会调用服务商。「不联网」在整理路径上成立，Chrome 同步是独立功能。

建议同步更新设置文案、README、隐私数据表及商店文案，列明 API 的字段和触发条件，说明有模型请求才可能计费。可同时注明网址仍包含路径，允许参与的 `file://` 标签会带本地路径。商店审核步骤可指定「打开同站三页」验纯本地，再用可归成一类的散标签验模型路径。

位置 [organize.js:170](../organize.js#L170) · [organize.js:205](../organize.js#L205) · [background.js:670](../background.js#L670) · [i18n.js:148](../i18n.js#L148) · [README.md:11](../README.md#L11) · [README.md:72](../README.md#L72) · [PRIVACY.md:14](../PRIVACY.md#L14) · [PRIVACY.md:47](../PRIVACY.md#L47) · [PRIVACY.md:128](../PRIVACY.md#L128) · [store/listing.md:28](../store/listing.md#L28) · [store/listing.md:54](../store/listing.md#L54) · [store/listing.md:99](../store/listing.md#L99)

## 建议改

### 1. 将 150 页上限施加在待发给模型的散标签上

现在侧栏和后台都在分本地组之前取前 150 个标签。保留模式中，前 150 页若都已分组，紧跟其后的三页同站散标签在纯本地模式下也不会整理，现有组还消耗了模型的容量。建议让本地分组看全部合格标签，再让 `capTabs` 限制发往模型的散标签，提示相应写成「最多发送 150 个散标签」。如果还要限制原生写入量，可以单独定义并对用户说明。

位置 [organize.js:14](../organize.js#L14) · [sidepanel.js:1879](../sidepanel.js#L1879) · [background.js:653](../background.js#L653)

### 2. 将后缀、产品例外和显示名分开维护

手写两段后缀表会把 `foo.edu.au` 和 `bar.edu.au` 都算成 `edu.au`。更长的公共后缀也无法表示。端口、大小写和 IPv6 在现有 URL 解析下表现一致，Unicode 域名与对应的 Punycode 会分到一起，但 `bücher.de` 的显示名是 `Xn--bcher-kva`。`mail.google.com` 独立、`docs.github.com` 并入 GitHub 是有意的产品规则。`HOST_NAMES` 和 `SITE_NAMES` 还会读到继承属性，例如单标签主机 `constructor` 的显示名是 `undefined`。

建议使用随扩展离线打包的公共后缀数据处理注册域名，随后应用产品例外。字典用 `Map` 或仅检查自有属性。若要改善国际化组名，在显示层按 Chrome 对国际化域名的处理原则决定何时显示 Unicode。

位置 [organize.js:50](../organize.js#L50) · [organize.js:67](../organize.js#L67) · [organize.js:75](../organize.js#L75) · [organize.js:105](../organize.js#L105)

### 3. 保留升级前关闭配色的用户选择

旧版保存 `useFolders: false` 后，升级会默认勾选配色开关并重新基于同名收藏取色，保存时还会同时保留两代键。建议按 `folderColors ?? useFolders ?? true` 读旧设置，下一次保存只写新键。

位置 [sidepanel.js:1807](../sidepanel.js#L1807) · [sidepanel.js:1816](../sidepanel.js#L1816) · [sidepanel.js:1895](../sidepanel.js#L1895)

### 4. 让右键菜单说明撤销何时失效

用户整理后手动移组，等药丸收起再打开菜单，`aiCanUndo` 返回 `false`，撤销项直接消失，用户看不到「标签已变动」的原因。现有 e2e 先打开菜单再移组，所以只验证了点击旧菜单项时的提示。菜单异步查询返回后也没有重查 `organizing`。建议查询返回可撤销、已失效或无快照的状态。已失效时在菜单内说明，并在查询返回后确认仍应展示该菜单。

位置 [background.js:791](../background.js#L791) · [sidepanel.js:2020](../sidepanel.js#L2020) · [tests/e2e/sidepanel.e2e.mjs:647](../tests/e2e/sidepanel.e2e.mjs#L647) · [organize-spec.md:57](./organize-spec.md#L57)

### 5. 补齐字典之外的英文组名，并明确词表约束

`tests/i18n.test.js` 已覆盖中英文键、函数参数与英文静态文案。网站组名直接由 `organize.js` 生成，英语界面下 `mail.qq.com` 仍显示「QQ 邮箱」。此外，英文模型请求的主体指令和示例标题是中文，目前只有类别词、语言说明和示例输出随语言切换。建议给 QQ 邮箱补英文名，按语言统一模型提示的表达。响应验证目前接受任意非禁用名，例如英文模式可创建中文类别组，类别本地化和自拟名长度都仅靠提示词。建议至少校验词表中已知类别的目标语言，并明确自拟名送入验证的字段。

位置 [organize.js:82](../organize.js#L82) · [organize.js:176](../organize.js#L176) · [organize.js:245](../organize.js#L245) · [tests/i18n.test.js:6](../tests/i18n.test.js#L6)

### 6. 将混合整理放进独立的 Chromium 测试窗口

现有测试通过把前面留下的 `site.test` 标签改到 `pre-N.test` 来隔离模型路径。这次完整 e2e 通过，后续置顶重命名仍通过书签 ID 取得网址，删除后撤销使用独立书签夹具。但共享窗口里的导航会改变之前的标签和认领状态，而且现有用例把纯本地分组和模型整理分开，没覆盖同一次请求内的本地补入、网站新组及模型补入。建议为整理建独立窗口，在导航前注册测试路由，断言实际发出的标签 ID 和原生组落点。无 Key 与有 Key 的纯本地菜单项均可直接断言模型请求次数为零。

位置 [tests/e2e/sidepanel.e2e.mjs:602](../tests/e2e/sidepanel.e2e.mjs#L602) · [tests/e2e/sidepanel.e2e.mjs:628](../tests/e2e/sidepanel.e2e.mjs#L628) · [tests/e2e/sidepanel.e2e.mjs:867](../tests/e2e/sidepanel.e2e.mjs#L867) · [tests/e2e/sidepanel.e2e.mjs:932](../tests/e2e/sidepanel.e2e.mjs#L932)

## 可以不改

### 精简后台对未分组结果的临时计算

纯本地分支计算的 `ungrouped` 和模型解析的 `ungrouped` 都会被 `aiOrganize` 按 `assigned` 覆盖。后台可以只组装分组结果，最后统一算一次。`parseResult` 作为纯函数仍可保留返回未分组 ID 的接口。

位置 [background.js:679](../background.js#L679) · [background.js:701](../background.js#L701) · [organize.js:265](../organize.js#L265)

### 核对通过

重建模式的 `existingGroups` 为空，`joinBySite` 会将全部合格参与标签交给 `groupBySite`，原组成员参与重建符合模式语义。两路补入都经过 `keep`，关掉、固定、换网址和在保留模式中已移进组的标签会从待写入 ID 中删掉。模型结果内重复 ID 由首个有效目标取得，无效小组不占用成员。药丸成功态停留 15 秒，撤销记录的生命周期由后台会话存储决定。 [background.js:657](../background.js#L657) · [background.js:676](../background.js#L676) · [organize.js:245](../organize.js#L245) · [organize-motion.js:91](../organize-motion.js#L91)

共 12 条必须改、6 条建议改，报告路径为 `docs/review-f14771f.md`。

---

## 处理记录（2026-11-30，Claude）

必须改 12 条：

| # | 处理 | 怎么改的 |
|---|---|---|
| 1 | 改 | 快照 `after` 记整理完时窗口里全部非固定标签的顺序和分组。撤销前核对：这次动过的标签都还在，且整理完时的标签里还在的那些相对顺序和分组没变。关别的标签、开新标签不影响；重排、移组就失效。 |
| 2 | 改 | 每次整理一个 `opId`。开始时写进 `closedOnly` 记录；写快照前检查 session 里的记录还是不是这个 `opId`，不是就说明已被撤销重开过，不再记关掉的标签。开始新整理时清掉上一次的记录。`aiUndo` 可按 `opId` 校验。 |
| 3 | 改 | 模型可分配的 id 限定为发给它的 `rest` 与写入时 `valid` 的交集。合并后每个 id 先到先得，只进一个组。 |
| 4 | 改 | 进入写入队列后从 `storage.session` 重读锁定组，锁定组不收补入，锁定组里的标签退出本次写入。重建模式下标签的组和开始时不一样的也退出。 |
| 5 | 改 | 快照加 `phase`：writing / done。只有 done 才按 `after` 核对；writing 和只关重复标签的，只核对涉及的标签还在。 |
| 6 | 改 | 地址读取、规范化、权限申请全部移进 `useModel` 分支，纯本地整理不碰 `base`。 |
| 7 | 改 | 写入前 `reviewSiteGroups` 复核本地组：原网站成员过滤后不够 3 个就解散。模型补入不算入阈值。 |
| 8 | 改 | 前后台的「至少 3 个」改为「至少 2 个散标签，或有可补的已有组」。有本地组或已有组时 1 个散标签也问模型。 |
| 9 | 改 | 提示词要求补入已有组回传 `groupId`、补入本地组回传 `site`；`parseResult` 优先按这两个字段找，只给 `title` 时名字唯一匹配才算补入，多候选按新建处理。 |
| 10 | 改 | 禁用名比较单独做 NFKC、小写、去词内空白；判断移到新建分支，用户组叫 Other 也能收补入。 |
| 11 | 改 | `siteOf` 先去 DNS 尾点。 |
| 12 | 改 | 设置文案、README、PRIVACY 中英文数据表和正文、商店文案补齐发送的组信息、`file://` 路径、只在需要模型时计费；商店审核步骤分纯本地和模型两条。 |

建议改 6 条：

| # | 处理 | 说明 |
|---|---|---|
| 1 | 改 | 150 上限只管发给模型的散标签，本地分组看全部。提示文案同步。 |
| 2 | 部分 | 字典改用 `Object.hasOwn`；QQ 邮箱补英文名。公共后缀表和 punycode 显示不动，等真实样本看有没有必要。 |
| 3 | 改 | 读设置时 `folderColors ?? useFolders ?? true`，保存时丢掉旧键。 |
| 4 | 改 | `aiCanUndo` 走队列，返回 ok / stale / none；stale 时菜单显示「上次整理已不能撤销（标签被动过）」，点了解释原因，并清掉记录。查询返回后重查 `organizing`。 |
| 5 | 部分 | 补 QQ Mail 英文名。英文模型提示仍是中文主体，类别词目标语言不校验，等样本。 |
| 6 | 不改 | e2e 独立窗口留给下次拆分 e2e 时一起做。 |

验证：单测 53 项、e2e 176 项通过。

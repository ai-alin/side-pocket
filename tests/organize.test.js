// 测整理标签的纯逻辑。数据都是假的，不启动 Chrome，也不访问模型接口。

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_ORGANIZE_TABS, MIN_SITE_GROUP, MIN_MODEL_GROUP, CATEGORIES, assignColors, buildRequest, chatTimeout, capTabs, findDuplicates,
  gatherBySite, groupBySite, isBannedName, joinBySite, nameBySite, normalizeBase, parseResult, pickTabs, reviewSiteGroups, siteName, siteOf,
} from '../organize.js';

const make = (urls, start = 0) => urls.map((url, i) => ({ id: start + i + 1, index: start + i, title: `t${i}`, url }));

test('网站识别：去 www、认两段后缀、特殊主机单独算，本地文件和 IP 直接用主机名', () => {
  assert.equal(siteOf('https://www.github.com/a/b'), 'github.com');
  assert.equal(siteOf('https://docs.github.com/'), 'github.com');
  assert.equal(siteOf('https://www.icbc.com.cn/x'), 'icbc.com.cn');
  assert.equal(siteOf('https://bbc.co.uk/'), 'bbc.co.uk');
  assert.equal(siteOf('https://jalammar.github.io/post'), 'jalammar.github.io');
  assert.equal(siteOf('https://mail.google.com/mail'), 'mail.google.com');
  assert.equal(siteOf('https://scholar.google.com/'), 'scholar.google.com');
  assert.equal(siteOf('https://www.google.com/search?q=1'), 'google.com');
  assert.equal(siteOf('http://localhost:3000/'), 'localhost');
  assert.equal(siteOf('http://127.0.0.1:8000/'), '127.0.0.1');
  assert.equal(siteOf('file:///tmp/a.html'), 'file');
  assert.equal(siteOf('not a url'), '');
  assert.equal(siteOf('https://github.com./x'), 'github.com'); // DNS 尾点
  assert.equal(siteOf('https://WWW.Example.COM.CN./'), 'example.com.cn');
});

test('网站常用名：表内按语言取，特殊主机优先，表外用域名主体首字母大写', () => {
  assert.equal(siteName('github.com'), 'GitHub');
  assert.equal(siteName('feishu.cn', 'zh'), '飞书');
  assert.equal(siteName('feishu.cn', 'en'), 'Feishu');
  assert.equal(siteName('mail.google.com'), 'Gmail');
  assert.equal(siteName('google.com'), 'Google');
  assert.equal(siteName('starmap.example'), 'Starmap');
  assert.equal(siteName('jalammar.github.io'), 'Jalammar');
  assert.equal(siteName('127.0.0.1'), '127.0.0.1');
  assert.equal(siteName('file', 'en'), 'Local files');
  assert.equal(siteName(''), '');
  assert.equal(siteName('constructor'), 'Constructor'); // 不读原型链
  assert.equal(siteName('mail.qq.com', 'en'), 'QQ Mail');
});

test('门户域名按子域名算网站：Google 账号、开发者后台、One 各算各的，账号的两个主机算一个', () => {
  assert.equal(siteOf('https://accounts.google.com/v3/signin'), 'myaccount.google.com');
  assert.equal(siteOf('https://myaccount.google.com/u/3/'), 'myaccount.google.com');
  assert.equal(siteOf('https://one.google.com/plans'), 'one.google.com');
  assert.equal(siteOf('https://chrome.google.com/webstore/devconsole'), 'chrome.google.com');
  assert.equal(siteOf('https://www.microsoft.com/zh-cn/'), 'microsoft.com');
  assert.equal(siteOf('https://docs.github.com/'), 'github.com'); // 不是门户，照旧按注册域名
  assert.equal(siteName('myaccount.google.com'), 'Google 账号');
  assert.equal(siteName('one.google.com'), 'Google One');
  assert.equal(siteName('chrome.google.com'), 'Chrome 应用商店');
  assert.equal(siteName('notebook.google.com'), 'Google Notebook'); // 没收录的子域名：门户名加子域名
  assert.equal(siteName('larkoffice.com'), '飞书');
});

test('模型建的组全是同一个网站时改用网站名，已有本地组就并进去；混合的、内网地址的不改', () => {
  const tabs = make(['https://drivemby.com/a', 'https://drivemby.com/b', 'https://linux.do/', 'https://v2ex.com/', 'http://192.168.0.10:8081/', 'http://192.168.0.10:8081/x', 'https://github.com/z']);
  const groups = [
    { site: 'github.com', title: 'GitHub', tabIds: [90, 91, 92, 93, 94] },
    { title: '视频', color: 'red', tabIds: [1, 2] },
    { title: '社区', tabIds: [3, 4] },
    { title: '开发', tabIds: [5, 6] },
    { title: '开发', tabIds: [7] },
    { title: '工作', groupId: 8, tabIds: [1] },
  ];
  assert.deepEqual(nameBySite(groups, tabs), [
    { site: 'github.com', title: 'GitHub', tabIds: [90, 91, 92, 93, 94, 7] },
    { title: 'Drivemby', color: 'red', tabIds: [1, 2] },
    { title: '社区', tabIds: [3, 4] },
    { title: '开发', tabIds: [5, 6] },
    { title: '工作', groupId: 8, tabIds: [1] },
  ]);
  assert.equal(groups[0].tabIds.length, 5); // 不改入参
});

test('兜底：没归组的标签里同网站够 2 个的按网站成组，已有本地组就并进去；单个的和内网地址不动', () => {
  const loose = make(['https://myaccount.google.com/a', 'https://accounts.google.com/b', 'https://github.com/z', 'https://solo.example/', 'http://192.168.0.10:8081/', 'http://192.168.0.10:8081/x', 'https://myaccount.google.com/c']);
  const groups = [{ site: 'github.com', title: 'GitHub', tabIds: [90, 91, 92, 93, 94] }, { title: 'AI', tabIds: [80, 81] }];
  assert.deepEqual(gatherBySite(groups, loose), [
    { site: 'github.com', title: 'GitHub', tabIds: [90, 91, 92, 93, 94, 3] },
    { title: 'AI', tabIds: [80, 81] },
    { site: 'myaccount.google.com', title: 'Google 账号', tabIds: [1, 2, 7] },
  ]);
  assert.equal(groups[0].tabIds.length, 5); // 不改入参
});

test('本地分组：同网站满 5 个成组并用常用名，不够的留作散标签，都按标签栏顺序', () => {
  assert.equal(MIN_SITE_GROUP, 5);
  const tabs = make([
    'https://github.com/a', 'https://claude.ai/chat/1', 'https://www.github.com/b', 'https://feishu.cn/docs/1',
    'https://docs.github.com/c', 'https://claude.ai/chat/2', 'https://mail.google.com/', 'https://www.google.com/search',
    'https://github.com/d', 'https://claude.ai/chat/3', 'https://github.com/e', 'https://claude.ai/chat/4',
  ]).reverse(); // 乱序输入
  const { groups, rest } = groupBySite(tabs);
  assert.deepEqual(groups, [{ site: 'github.com', title: 'GitHub', tabIds: [1, 3, 5, 9, 11] }]);
  assert.deepEqual(rest.map((t) => t.id), [2, 4, 6, 7, 8, 10, 12]);
  assert.deepEqual(groupBySite(make(['https://a.example/1', 'https://a.example/2']), { min: 2 }).groups[0].tabIds, [1, 2]);
  assert.deepEqual(groupBySite([]), { groups: [], rest: [] });
});

test('写入前复核本地组：成员关掉后不够数的解散，够数的只留还在的', () => {
  const groups = [{ site: 'a.example', title: 'A', tabIds: [1, 2, 3] }, { site: 'b.example', title: 'B', tabIds: [4, 5, 6] }];
  assert.deepEqual(reviewSiteGroups(groups, [1, 2, 3, 5, 6, 9], { min: 3 }), [{ site: 'a.example', title: 'A', tabIds: [1, 2, 3] }]);
  assert.deepEqual(reviewSiteGroups(groups, [1, 2, 3, 5, 6], { min: 2 }).map((g) => g.tabIds), [[1, 2, 3], [5, 6]]);
  assert.deepEqual(reviewSiteGroups(groups, [1, 2, 3, 4, 5, 6]), []); // 默认要 5 个
});

test('禁用名：全角、词内空格、大小写都认；正常名字不受影响', () => {
  for (const bad of ['其他', ' 其 他 ', 'Ｏｔｈｅｒ', 'MISC', 'Un categorized', '杂\u200b项']) assert.ok(isBannedName(bad), bad);
  for (const ok of ['其他工具', 'Others Inc', '文档', 'GitHub']) assert.ok(!isBannedName(ok), ok);
});

test('补进已有组：和组里多数成员同网站的散标签补进去，组里网站杂的不补', () => {
  const existing = [
    { id: 8, title: '工作', urls: ['https://feishu.cn/a', 'https://feishu.cn/b', 'https://notion.so/x'] },
    { id: 9, title: '杂', urls: ['https://a.example/', 'https://b.example/'] },
  ];
  const tabs = make(['https://www.feishu.cn/c', 'https://a.example/2', 'https://zhihu.com/']);
  const { joined, rest } = joinBySite(tabs, existing);
  assert.deepEqual(joined, [{ groupId: 8, tabIds: [1] }]);
  assert.deepEqual(rest.map((t) => t.id), [2, 3]);
});

test('请求只带散标签的 id、标题、裁过的网址和网站，不带收藏文件夹；提示词按词表、禁其他、不猜任务', () => {
  const tabs = [
    { id: 1, title: '工作', url: 'https://user:pass@example.test:8443/team?secret=1#private', index: 3, groupId: 8 },
    { id: 2, title: '本地文件', url: 'file:///tmp/work.html?secret=2#private', pinned: false },
  ];
  const request = buildRequest({ tabs, lang: 'zh', model: 'test-model' });
  assert.equal(request.model, 'test-model');
  assert.equal(request.temperature, 0.2);
  assert.deepEqual(request.response_format, { type: 'json_object' });
  const system = request.messages[0].content;
  assert.match(system, /不要猜测标签之间是不是同一个项目或任务/);
  assert.match(system, /同一个 site 的标签放在一起/);
  for (const c of CATEGORIES) assert.ok(system.includes(`${c.zh}：${c.scope}`), c.zh);
  assert.match(system, /不看标题里出现了什么词/);
  assert.match(system, /不要把其中一个网站单独拆成一组和类别组并列/);
  assert.match(system, /账号、登录、设置、订阅、套餐、账单这类页面跟着它所属的产品走/);
  assert.match(system, /不要新建这类名字的组：其他/);
  assert.match(system, /找不到同伴的标签不要放进任何组/);
  assert.doesNotMatch(system, /文件夹|分成 \d+ 到 \d+ 组|尽量多的标签进组/);
  assert.match(system, /示例输入：.*\n示例输出：/);
  assert.match(system, /补进已有组的项用 groupId 或 site 代替 title/);
  assert.deepEqual(JSON.parse(request.messages[1].content), {
    tabs: [
      { id: 1, title: '工作', url: 'https://example.test:8443/team', site: 'example.test' },
      { id: 2, title: '本地文件', url: 'file:///tmp/work.html', site: 'file' },
    ],
  });
  const en = buildRequest({ tabs, lang: 'en', model: 'm' }).messages[0].content;
  for (const c of CATEGORIES) assert.ok(en.includes(`${c.en}：${c.scope}`), c.en);
  assert.match(en, /Use English category names/);
});

test('请求带本地组和已有组，各有说明', () => {
  const localGroups = [{ site: 'github.com', title: 'GitHub', tabIds: [1, 2, 3], extra: 'x' }];
  const existingGroups = [{ id: 8, title: '工作', color: 'cyan', tabIds: [4], collapsed: true }];
  const request = buildRequest({ tabs: [], localGroups, existingGroups, lang: 'zh', model: 'm' });
  assert.match(request.messages[0].content, /localGroups 是已经按网站分好的组，成员不变，组名不改.*"site": 该组的 site/);
  assert.match(request.messages[0].content, /existingGroups 是用户自己建的组.*"groupId": 该组的 id/);
  const data = JSON.parse(request.messages[1].content);
  assert.deepEqual(data.localGroups, [{ title: 'GitHub', site: 'github.com', tabIds: [1, 2, 3] }]);
  assert.deepEqual(data.existingGroups, [{ id: 8, title: '工作', color: 'cyan', tabIds: [4] }]);
  assert.ok(!('localGroups' in JSON.parse(buildRequest({ tabs: [], lang: 'zh', model: 'm' }).messages[1].content)));
});

test('结果解析：去围栏、清理组名、丢禁用名和编造的 id，新组至少 2 个，散的留在组外', () => {
  assert.equal(MIN_MODEL_GROUP, 2);
  const data = { groups: [
    { title: '单个', color: 'pink', tabIds: [1, 1, 99] },
    { title: ' 其他 ', color: 'red', tabIds: [1, 2] },
    { title: 'Misc', tabIds: [1, 2] },
    { title: '其 他', tabIds: [1, 2] },
    { title: 'Ｏｔｈｅｒ', tabIds: [1, 2] },
    { title: ' 文档 ', color: 'red', tabIds: [1, 2, 2, 99] },
    { title: ` ${'📚'.repeat(25)} `, color: '未知', tabIds: [2, 4, 3, '5'] },
    { title: ' 日历 ', color: 'orange', tabIds: [6, 7] },
    { title: ' ', tabIds: [5, 8] },
    null,
  ] };
  const result = parseResult(`\n\`\`\`json\n${JSON.stringify(data)}\n\`\`\`\n`, { validIds: new Set([1, 2, 3, 4, 5, 6, 7, 8]) });
  assert.deepEqual(result, { groups: [
    { title: '文档', color: 'red', tabIds: [1, 2] },
    { title: '📚'.repeat(24), color: undefined, tabIds: [4, 3] },
    { title: '日历', color: 'orange', tabIds: [6, 7] },
  ], ungrouped: [5, 8] });
  assert.deepEqual(parseResult('{"groups":[]}', { validIds: [1, 2] }), { groups: [], ungrouped: [1, 2] });
  for (const invalid of ['非 JSON', '{}', 'null', '{"groups":42}']) {
    assert.throws(() => parseResult(invalid, { validIds: [] }), /读不懂模型返回的分组结果/);
  }
});

test('结果解析：本地组按 site 接收补入，已有组按 groupId 接收补入，顺序是本地组、已有组、新组', () => {
  const localGroups = [{ site: 'github.com', title: 'GitHub', tabIds: [1, 2, 3] }];
  const existingGroups = [{ id: 8, title: ' Work ', color: 'cyan', tabIds: [4, 5] }];
  const raw = { groups: [
    { title: 'AI', color: 'purple', tabIds: [6, 7, 1] },
    { site: 'github.com', tabIds: [9] },
    { groupId: 8, title: '随便写的名字', color: 'pink', tabIds: [10, 4, 99] },
    { title: '单', color: 'grey', tabIds: [11] },
    { groupId: 404, tabIds: [12] }, // 不存在的组：没有 title，什么都不做
  ] };
  assert.deepEqual(parseResult(JSON.stringify(raw), { validIds: [1, 2, 3, 4, 5, 6, 7, 9, 10, 11, 12], existingGroups, localGroups }), {
    groups: [
      { site: 'github.com', title: 'GitHub', tabIds: [1, 2, 3, 9] },
      { title: ' Work ', color: 'cyan', groupId: 8, tabIds: [10] },
      { title: 'AI', color: 'purple', tabIds: [6, 7] },
    ],
    ungrouped: [11, 12],
  });
});

test('结果解析：只给 title 时按名字补入，名字能同时匹配多个组就不补、按新建处理；用户组叫 Other 也能收补入', () => {
  const localGroups = [{ site: 'kimi.com', title: 'Kimi', tabIds: [1, 2, 3] }, { site: 'moonshot.cn', title: 'Kimi', tabIds: [4, 5, 6] }];
  const existingGroups = [{ id: 8, title: 'Other', color: 'cyan', tabIds: [7] }, { id: 9, title: '工作', tabIds: [8] }, { id: 10, title: ' 工作 ', tabIds: [9] }];
  const raw = { groups: [
    { title: 'kimi', tabIds: [11, 12] },
    { title: 'other', tabIds: [13] },
    { title: '工作', tabIds: [14, 15] },
  ] };
  assert.deepEqual(parseResult(JSON.stringify(raw), { validIds: [11, 12, 13, 14, 15], existingGroups, localGroups }), {
    groups: [
      ...localGroups,
      { title: 'Other', color: 'cyan', groupId: 8, tabIds: [13] },
      { title: 'kimi', color: undefined, tabIds: [11, 12] },
      { title: '工作', color: undefined, tabIds: [14, 15] },
    ],
    ungrouped: [],
  });
});

test('组名折成一行，清掉控制字符，已有组按干净的名字匹配', () => {
  const groups = [
    { title: '​\u0000', tabIds: [1, 2] },
    { title: ' 阅﻿读\n​\t 清\u0000单 ', color: 'pink', tabIds: [1, 2] },
    { title: ' 工​作\n', tabIds: [3] },
  ];
  const existingGroups = [{ id: 8, title: '工作', color: 'cyan', tabIds: [4] }];
  assert.deepEqual(parseResult(JSON.stringify({ groups }), { validIds: [1, 2, 3, 4], existingGroups }), {
    groups: [
      { title: '工作', color: 'cyan', groupId: 8, tabIds: [3] },
      { title: '阅读 清单', color: 'pink', tabIds: [1, 2] },
    ],
    ungrouped: [],
  });
});

test('配色：同名收藏文件夹的颜色优先，模型给的合法颜色其次，其余轮着用；已有组不动', () => {
  const groups = [
    { title: 'Work', tabIds: [1] },
    { title: 'AI', color: 'purple', tabIds: [2] },
    { title: 'x', tabIds: [3] },
    { title: 'y', color: 'bogus', tabIds: [4] },
    { title: 'old', color: 'cyan', groupId: 8, tabIds: [5] },
  ];
  const folders = [{ title: ' work ', color: 'green' }, { title: 'AI', color: 'bogus' }];
  assert.deepEqual(assignColors(groups, folders).map((g) => g.color), ['green', 'purple', 'grey', 'blue', 'cyan']);
});

test('重复标签按完整网址查找，忽略片段，保留下标最小的标签', () => {
  const tabs = [
    { id: 3, index: 3, url: 'https://example.test/?q=1#same' },
    { id: 4, index: 4, url: 'https://example.test/?q=2' },
    { id: 2, index: 2, url: 'https://example.test/?q=1' },
    { id: 1, index: 1, url: 'https://example.test/?q=1#oldest' },
    { id: 5, index: 5, url: 'https://example.test/?q=2#same' },
  ];
  assert.deepEqual(findDuplicates(tabs), [2, 3, 5]);
  assert.deepEqual(tabs.map((t) => t.id), [3, 4, 2, 1, 5]);
});

test('只选未固定的 HTTP、HTTPS 和本地文件标签', () => {
  const tabs = ['https://example.test', 'http://localhost', 'file:///tmp/example.html', 'chrome://newtab/', 'about:blank',
    'chrome-extension://example/sidepanel.html', 'ftp://example.test', undefined].map((url, id) => ({ url, id }));
  tabs.push({ id: 8, url: 'https://example.test', pinned: true });
  assert.deepEqual(pickTabs(tabs).map((t) => t.id), [0, 1, 2]);
});

test('按标签栏顺序取前 150 个，报告没参与的数量，不改原数组', () => {
  assert.equal(MAX_ORGANIZE_TABS, 150);
  const tabs = Array.from({ length: MAX_ORGANIZE_TABS + 2 }, (_, index) => ({ id: 1000 - index, index })).reverse();
  const { tabs: capped, dropped } = capTabs(tabs);
  assert.equal(dropped, 2);
  assert.deepEqual(capped, tabs.slice(2).reverse());
  assert.equal(tabs[0].index, MAX_ORGANIZE_TABS + 1);
  assert.deepEqual(capTabs(capped), { tabs: capped, dropped: 0 });
  assert.deepEqual(capTabs([]), { tabs: [], dropped: 0 });
});

test('接口地址补协议、去尾斜杠，只允许本机用 HTTP', () => {
  assert.equal(normalizeBase(' api.example.test/v1///?foo=bar#x '), 'https://api.example.test/v1');
  assert.equal(normalizeBase('https://api.example.test/'), 'https://api.example.test');
  assert.equal(normalizeBase('http://localhost:11434/v1/'), 'http://localhost:11434/v1');
  assert.equal(normalizeBase('http://127.0.0.1:8000/v1'), 'http://127.0.0.1:8000/v1');
  assert.throws(() => normalizeBase('http://api.example.test/v1'), /HTTPS/);
  assert.throws(() => normalizeBase('http://localhost.example.test/v1'), /HTTPS/);
  assert.throws(() => normalizeBase('https://*.example.test/v1'), /有效的接口地址/);
});

test('超时按标签数放宽：90 秒起，每个标签 0.3 秒，150 秒封顶', () => {
  assert.equal(chatTimeout(), 90000);
  assert.equal(chatTimeout(80), 114000);
  assert.equal(chatTimeout(150), 135000);
  assert.equal(chatTimeout(400), 150000);
});

test('名字硬拼的本地组：带上成员标题请模型起名，只改名不动成员；认识的网站、禁用名、类别词、撞名的都不改', () => {
  const tabs = [
    ...make(['https://prod-kuboard.epubgame.com/a', 'https://test-kuboard.epubgame.com/b', 'https://fortress.epubgame.com/c', 'https://prod-kuboard.epubgame.com/d', 'https://prod-kuboard.epubgame.com/e']),
    ...make(['https://github.com/a', 'https://github.com/b', 'https://github.com/c', 'https://github.com/d', 'https://github.com/e'], 5),
    ...make(['https://cmp.acme.test/1', 'https://ad.acme.test/2', 'https://amc.acme.test/3', 'https://cmp.acme.test/4', 'https://cmp.acme.test/5'], 10),
    ...make(['http://10.0.0.8/1', 'http://10.0.0.8/2', 'http://10.0.0.8/3', 'http://10.0.0.8/4', 'http://10.0.0.8/5'], 15),
  ].map((t, i) => ({ ...t, title: i < 5 ? (i === 2 ? 'fortress' : '\u200bKuboard') : `页面 ${i}` }));
  const { groups } = groupBySite(tabs);
  assert.deepEqual(groups.map((g) => [g.title, !!g.guess, g.titles]), [
    ['Epubgame', true, ['Kuboard', 'fortress']], ['GitHub', false, undefined],
    ['Acme', true, ['页面 10', '页面 11', '页面 12', '页面 13', '页面 14']], ['10.0.0.8', false, undefined],
  ]);
  const request = buildRequest({ tabs: [], localGroups: groups, lang: 'zh', model: 'm' });
  assert.match(request.messages[0].content, /带 needsName 的组/);
  assert.deepEqual(JSON.parse(request.messages[1].content).localGroups.map((g) => [g.site, g.needsName, g.sampleTitles]), [
    ['epubgame.com', true, ['Kuboard', 'fortress']], ['github.com', undefined, undefined],
    ['acme.test', true, ['页面 10', '页面 11', '页面 12', '页面 13', '页面 14']], ['10.0.0.8', undefined, undefined],
  ]);
  const raw = { groups: [
    { site: 'epubgame.com', title: ' Kuboard ', tabIds: [] },
    { site: 'github.com', title: '代码', tabIds: [] },
    { site: 'acme.test', title: '开发', tabIds: [] },
    { site: 'acme.test', title: '其 他', tabIds: [] },
    { site: 'acme.test', title: 'kuboard', tabIds: [] },
  ] };
  const result = parseResult(JSON.stringify(raw), { validIds: [], localGroups: groups });
  assert.deepEqual(result.groups.map((g) => g.title), ['Kuboard', 'GitHub', 'Acme', '10.0.0.8']);
  assert.deepEqual(result.groups[0], { site: 'epubgame.com', title: 'Kuboard', tabIds: [1, 2, 3, 4, 5] }); // 不带 guess 和 titles
});

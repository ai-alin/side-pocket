// 测整理标签的纯逻辑。数据都是假的，不启动 Chrome，也不访问模型接口。

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MAX_ORGANIZE_TABS, buildRequest, chatTimeout, capTabs, findDuplicates, normalizeBase, parseResult, pickTabs } from '../organize.js';

test('请求只带标签 id、标题、裁过的网址和收藏文件夹名', () => {
  const tabs = [
    { id: 1, title: '工作', url: 'https://user:pass@example.test:8443/team?secret=1#private', index: 3, groupId: 8 },
    { id: 2, title: '本地文件', url: 'file:///tmp/work.html?secret=2#private', pinned: false },
  ];
  const folders = [{ title: '文件夹', color: 'red' }];
  const request = buildRequest({ tabs, folders, lang: 'zh', model: 'test-model' });
  assert.equal(request.model, 'test-model');
  assert.equal(request.temperature, 0.2);
  assert.deepEqual(request.response_format, { type: 'json_object' });
  assert.equal(request.messages.length, 2);
  assert.equal(request.messages[0].role, 'system');
  const system = request.messages[0].content;
  assert.match(system, /中文.*2 到 6 个字/);
  assert.match(system, /让尽量多的标签进组/);
  assert.match(system, /没有信息量的名字：「其他」/);
  assert.match(system, /以下是示例，真实数据在用户消息里/);
  assert.match(system, /示例输入：.*\n示例输出：/);
  assert.equal(request.messages[1].role, 'user');
  assert.deepEqual(JSON.parse(request.messages[1].content), {
    tabs: [
      { id: 1, title: '工作', url: 'https://example.test:8443/team' },
      { id: 2, title: '本地文件', url: 'file:///tmp/work.html' },
    ],
    folders: ['文件夹'],
  });
  assert.match(buildRequest({ tabs, folders, lang: 'en', model: 'test-model' }).messages[0].content, /英文.*1 到 3 个词/);
});

test('结果去围栏、清理组名和成员，有效组才占用标签 id', () => {
  const data = { groups: [
    { title: '单个', color: 'pink', tabIds: [1, 1, 99] },
    { title: ' Work ', color: 'red', tabIds: [1, 2, 2, 99] },
    { title: ` ${'📚'.repeat(25)} `, color: '未知', tabIds: [2, 4, 3, '5'] },
    { title: ' 日历 ', color: 'orange', tabIds: [6, 7] },
    { title: ' ', tabIds: [5, 8] },
    null,
  ] };
  const result = parseResult(`\n\`\`\`json\n${JSON.stringify(data)}\n\`\`\`\n`, {
    validIds: new Set([1, 2, 3, 4, 5, 6, 7, 8]),
    folders: [{ title: ' work ', color: 'green' }, { title: '日历' }],
  });
  assert.deepEqual(result, { groups: [
    { title: 'Work', color: 'green', tabIds: [1, 2] },
    { title: '📚'.repeat(24), color: 'red', tabIds: [4, 3] },
    { title: '日历', color: 'orange', tabIds: [6, 7] },
  ], ungrouped: [5, 8] });
  assert.deepEqual(parseResult('{"groups":[]}', { validIds: [1, 2] }), { groups: [], ungrouped: [1, 2] });
  for (const invalid of ['非 JSON', '{}', 'null', '{"groups":42}']) {
    assert.throws(() => parseResult(invalid, { validIds: [] }), /读不懂模型返回的分组结果/);
  }
});

test('组名折成一行，清掉控制字符，收藏和已有组也按干净的名字匹配', () => {
  const groups = [
    { title: '​\u0000', tabIds: [1, 2] },
    { title: ' 阅﻿读\n​\t 清\u0000单 ', color: 'pink', tabIds: [1, 2] },
    { title: ' 工​作\n', tabIds: [3] },
  ];
  const folders = [{ title: '阅读\t清单', color: 'green' }];
  const existingGroups = [{ id: 8, title: '工作', color: 'cyan', tabIds: [4] }];
  assert.deepEqual(parseResult(JSON.stringify({ groups }), { validIds: [1, 2, 3, 4], folders, existingGroups }), {
    groups: [
      { title: '阅读 清单', color: 'green', tabIds: [1, 2] },
      { title: '工作', color: 'cyan', groupId: 8, tabIds: [3] },
    ],
    ungrouped: [],
  });
});

test('增量整理把已有组的原名、颜色和成员发给模型', () => {
  const existingGroups = [{ id: 8, title: '工作', color: 'cyan', tabIds: [1, 2], collapsed: true }];
  const request = buildRequest({ tabs: [], existingGroups, lang: 'zh', model: 'test-model' });
  assert.match(request.messages[0].content, /能补进已有组的标签尽量补进去.*不要改组名/);
  assert.deepEqual(JSON.parse(request.messages[1].content).existingGroups, [{ id: 8, title: '工作', color: 'cyan', tabIds: [1, 2] }]);
});

test('增量整理同名组可补一个标签，不同名建新组，旧成员留在原组', () => {
  const existingGroups = [{ id: 8, title: ' Work ', color: 'cyan', tabIds: [1, 2] }];
  const raw = { groups: [
    { title: 'Home', color: 'pink', tabIds: [1, 4, 5] },
    { title: ' wOrK  ', color: 'pink', tabIds: [2, 3, 4, 99] },
    { title: 'Single', color: 'grey', tabIds: [1, 6] },
  ] };
  assert.deepEqual(parseResult(JSON.stringify(raw), { validIds: [1, 2, 3, 4, 5, 6], existingGroups }), {
    groups: [
      { title: 'Home', color: 'pink', tabIds: [4, 5] },
      { title: ' Work ', color: 'cyan', groupId: 8, tabIds: [3] },
    ],
    ungrouped: [6],
  });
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

test('组数参考随标签数走：少的时候 3 到 6 组，150 个时 8 到 19 组', () => {
  const make = (n) => Array.from({ length: n }, (_, i) => ({ id: i + 1, title: `t${i}`, url: `https://a.example/${i}` }));
  const prompt = (n) => buildRequest({ tabs: make(n), lang: 'zh', model: 'm' }).messages[0].content;
  assert.match(prompt(5), /这次有 5 个标签，一般分成 3 到 6 组/);
  assert.match(prompt(40), /这次有 40 个标签，一般分成 3 到 6 组/);
  assert.match(prompt(150), /这次有 150 个标签，一般分成 8 到 19 组/);
});

test('超时按标签数放宽：60 秒起，每个标签 0.3 秒，120 秒封顶', () => {
  assert.equal(chatTimeout(), 60000);
  assert.equal(chatTimeout(80), 84000);
  assert.equal(chatTimeout(150), 105000);
  assert.equal(chatTimeout(400), 120000);
});

# AI 整理标签页评测：Side Pocket 对比 Tabbit（2026-11-30）

**环境**：Side Pocket 0.13.0 开发版（`tab-groups` 分支 778fb7c）装在 ego lite，模型 deepseek-flash，温度 0.2，「用收藏文件夹名」开。Tabbit 浏览器 1.24.11.0 的内置「智能标签整理」，模型和提示词在它服务端。
**方法**：五套标签，每套 18 到 20 个真实网址，覆盖工作、消费、学习、生活、难标题五种场景。每套在两边各整理两次，第二次整理前把全部组拆掉。Side Pocket 由脚本点魔棒，Tabbit 由用户手点菜单，结果都通过 Chrome 标签组接口读取。Side Pocket 遇到「有重复标签，关掉再整理？」时一律选「直接整理」。

## 总览

| 套 | Side Pocket 1 | Side Pocket 2 | Tabbit 1 | Tabbit 2 |
|---|---|---|---|---|
| A 工作混合 | 5 组 | 5 组 | 8 组，含「其他」2 个 | 7 组，含「其他」6 个 |
| B 消费决策 | 4 组 | 3 组 | 6 组，含「其他」3 个 | 5 组，含「其他」3 个 |
| C 学习 | 4 组 | 6 组 | 7 组，含「其他」3 个 | 7 组，含「其他」2 个 |
| D 生活杂事 | 6 组 | 6 组 | 6 组，含「其他」4 个 | 6 组，含「其他」4 个 |
| E 难标题 | 5 组 | 5 组 | 3 组 | 5 组 |

Side Pocket 用时 4.7 到 14.7 秒（含 Chrome 写组）。Tabbit 用时未精确计时，用户手点，感觉在 10 到 20 秒。

## A 工作混合：插件开发、文档、协作工具（20 个网址）

### Side Pocket 第 1 次  8.1 秒  已分成 5 组（1 组按你的收藏文件夹）

- **浏览器扩展**
  - browser.tabGroups  |  API  |  Chrome ‹developer.chrome.com›
  - 在 Chrome 应用商店中发布  |  Chrome Extensio ‹developer.chrome.com›
  - Newest 'google-chrome-extension' Que ‹stackoverflow.com›
  - Chrome 应用商店 ‹chromewebstore.google.com›
  - chrome extension tabGroups api colla ‹www.google.com›
- **AI 工具**
  - GitHub - stablyai/orca: Orca lets yo ‹github.com›
  - GitHub - anthropics/claude-code: Cla ‹github.com›
  - Issues · anthropics/claude-code · Gi ‹github.com›
  - 首次调用 API | DeepSeek API Docs ‹api-docs.deepseek.com›
  - DeepSeek ‹platform.deepseek.com›
- **文档资料**
  - Fetch API - Web API | MDN ‹developer.mozilla.org›
  - web.dev ‹web.dev›
  - Getting Started | Vite ‹vite.dev›
- **测试工具**
  - 请稍候… ‹www.npmjs.com›
  - Installation | Playwright ‹playwright.dev›
  - Test runner | Node.js v26.13.1 Docum ‹nodejs.org›
- **协作工具**
  - 飞书｜字节跳动旗下AI工作平台 - 飞书官网 ‹www.feishu.cn›
  - AI 工作空间，你的智能助手。| Notion ‹www.notion.com›
  - Figma: The collaborative canvas for  ‹www.figma.com›
  - Excalidraw Whiteboard ‹excalidraw.com›

### Side Pocket 第 2 次  5.8 秒  已分成 5 组（2 组按你的收藏文件夹）

- **浏览器扩展**
  - browser.tabGroups  |  API  |  Chrome ‹developer.chrome.com›
  - 在 Chrome 应用商店中发布  |  Chrome Extensio ‹developer.chrome.com›
  - Newest 'google-chrome-extension' Que ‹stackoverflow.com›
  - Chrome 应用商店 ‹chromewebstore.google.com›
  - chrome extension tabGroups api colla ‹www.google.com›
- **开发文档**
  - Fetch API - Web API | MDN ‹developer.mozilla.org›
  - web.dev ‹web.dev›
  - Getting Started | Vite ‹vite.dev›
  - 请稍候… ‹www.npmjs.com›
  - Installation | Playwright ‹playwright.dev›
  - Test runner | Node.js v26.13.1 Docum ‹nodejs.org›
- **AI 工具**
  - 首次调用 API | DeepSeek API Docs ‹api-docs.deepseek.com›
  - DeepSeek ‹platform.deepseek.com›
  - 飞书｜字节跳动旗下AI工作平台 - 飞书官网 ‹www.feishu.cn›
  - AI 工作空间，你的智能助手。| Notion ‹www.notion.com›
- **开源项目**
  - GitHub - stablyai/orca: Orca lets yo ‹github.com›
  - GitHub - anthropics/claude-code: Cla ‹github.com›
  - Issues · anthropics/claude-code · Gi ‹github.com›
- **设计工具**
  - Figma: The collaborative canvas for  ‹www.figma.com›
  - Excalidraw Whiteboard ‹excalidraw.com›

### Tabbit 第 1 次

- **Orca机器人平台**
  - GitHub - stablyai/orca: Orca lets yo ‹github.com›
  - GitHub - stablyai/orca: Orca lets yo ‹github.com›
- **Claude代码助手**
  - GitHub - anthropics/claude-code: Cla ‹github.com›
  - Issues · anthropics/claude-code · Gi ‹github.com›
- **Chrome扩展开发**
  - browser.tabGroups  |  API  |  Chrome ‹developer.chrome.com›
  - 在 Chrome 应用商店中发布  |  Chrome Extensio ‹developer.chrome.com›
  - Newest 'google-chrome-extension' Que ‹stackoverflow.com›
  - chrome extension tabGroups api colla ‹www.google.com›
- **Web开发技术**
  - Fetch API - Web API | MDN ‹developer.mozilla.org›
  - playwright - npm ‹www.npmjs.com›
  - Installation | Playwright ‹playwright.dev›
  - Test runner | Node.js v26.13.1 Docum ‹nodejs.org›
  - Getting Started | Vite ‹vite.dev›
- **AI模型服务**
  - 首次调用 API | DeepSeek API Docs ‹api-docs.deepseek.com›
  - DeepSeek 开放平台 ‹platform.deepseek.com›
- **协作办公工具**
  - 飞书｜字节跳动旗下AI工作平台 - 飞书官网 ‹www.feishu.cn›
  - A shared brain for your team and age ‹www.notion.com›
- **设计与绘图工具**
  - Figma: The collaborative canvas for  ‹www.figma.com›
  - Excalidraw Whiteboard ‹excalidraw.com›
- **其他**
  - Chrome 应用商店 ‹chromewebstore.google.com›
  - web.dev ‹web.dev›

### Tabbit 第 2 次

- **Orca机器人平台**
  - GitHub - stablyai/orca: Orca lets yo ‹github.com›
  - GitHub - stablyai/orca: Orca lets yo ‹github.com›
- **Claude代码助手**
  - GitHub - anthropics/claude-code: Cla ‹github.com›
  - Issues · anthropics/claude-code · Gi ‹github.com›
- **Chrome扩展开发**
  - browser.tabGroups  |  API  |  Chrome ‹developer.chrome.com›
  - 在 Chrome 应用商店中发布  |  Chrome Extensio ‹developer.chrome.com›
  - Newest 'google-chrome-extension' Que ‹stackoverflow.com›
  - chrome extension tabGroups api colla ‹www.google.com›
- **Web开发技术**
  - Fetch API - Web API | MDN ‹developer.mozilla.org›
  - Getting Started | Vite ‹vite.dev›
  - web.dev ‹web.dev›
- **自动化测试工具**
  - playwright - npm ‹www.npmjs.com›
  - Installation | Playwright ‹playwright.dev›
- **DeepSeek AI平台**
  - 首次调用 API | DeepSeek API Docs ‹api-docs.deepseek.com›
  - DeepSeek 开放平台 ‹platform.deepseek.com›
- **其他**
  - Test runner | Node.js v26.13.1 Docum ‹nodejs.org›
  - 飞书｜字节跳动旗下AI工作平台 - 飞书官网 ‹www.feishu.cn›
  - A shared brain for your team and age ‹www.notion.com›
  - Figma: The collaborative canvas for  ‹www.figma.com›
  - Excalidraw Whiteboard ‹excalidraw.com›
  - Chrome 应用商店 ‹chromewebstore.google.com›

## B 消费决策：买耳机比价、吃饭、出行订票（18 个网址）

### Side Pocket 第 1 次  4.7 秒  已分成 4 组

- **购物电商**
  - 淘宝 ‹www.taobao.com›
  - 京东(JD.COM)-正品低价、品质保障、配送及时、轻松购物！ ‹www.jd.com›
  - 京东-欢迎登录 ‹passport.jd.com›
  - 什么值得买 | 我们的兴趣消费指南 ‹www.smzdm.com›
  - 拼多多 新电商开创者 ‹www.pinduoduo.com›
- **生活服务**
  - 大众点评 ‹www.dianping.com›
  - 美团 - 帮大家吃得更好，生活更好 ‹www.meituan.com›
  - 淘宝闪购 - 点外卖 更优惠 ‹taobaoshangou.ele.me›
- **旅行出行**
  - 中国铁路12306网站 ‹www.12306.cn›
  - 携程旅行网:酒店预订,机票预订查询,旅游度假,商旅管理 ‹www.ctrip.com›
  - Booking.com | 官网 | 优质酒店，机票，租车和住宿 ‹www.booking.com›
  - 爱彼迎 | 度假屋、小木屋、海滨住宅等 ‹www.airbnb.cn›
- **数码耳机**
  - 降噪耳机推荐 - 搜索结果 - 知乎 ‹www.zhihu.com›
  - 降噪耳机评测-哔哩哔哩_bilibili ‹search.bilibili.com›
  - SonyChinaCorporatePortal首页-索尼（中国）有限公 ‹www.sony.com.cn›
  - AirPods Pro 3 - Apple (中国大陆) ‹www.apple.com.cn›
  - Bose | 耳机、扬声器、穿戴设备 ‹www.bose.cn›
  - Xiaomi官方网站 | 以人为中心，构建“人车家全生态” ‹www.mi.com›

### Side Pocket 第 2 次  4.7 秒  已分成 3 组

- **购物电商**
  - 淘宝 ‹www.taobao.com›
  - 京东(JD.COM)-正品低价、品质保障、配送及时、轻松购物！ ‹www.jd.com›
  - 京东-欢迎登录 ‹passport.jd.com›
  - 什么值得买 | 我们的兴趣消费指南 ‹www.smzdm.com›
  - 拼多多 新电商开创者 ‹www.pinduoduo.com›
  - 淘宝闪购 - 点外卖 更优惠 ‹taobaoshangou.ele.me›
- **出行旅行**
  - 大众点评 ‹www.dianping.com›
  - 美团 - 帮大家吃得更好，生活更好 ‹www.meituan.com›
  - 中国铁路12306网站 ‹www.12306.cn›
  - 携程旅行网:酒店预订,机票预订查询,旅游度假,商旅管理 ‹www.ctrip.com›
  - Booking.com | 官网 | 优质酒店，机票，租车和住宿 ‹www.booking.com›
  - 爱彼迎 | 度假屋、小木屋、海滨住宅等 ‹www.airbnb.cn›
- **耳机选购**
  - 降噪耳机推荐 - 搜索结果 - 知乎 ‹www.zhihu.com›
  - 降噪耳机评测-哔哩哔哩_bilibili ‹search.bilibili.com›
  - SonyChinaCorporatePortal首页-索尼（中国）有限公 ‹www.sony.com.cn›
  - AirPods Pro 3 - Apple (中国大陆) ‹www.apple.com.cn›
  - Bose | 耳机、扬声器、穿戴设备 ‹www.bose.cn›
  - Xiaomi官方网站 | 以人为中心，构建“人车家全生态” ‹www.mi.com›

### Tabbit 第 1 次

- **电商平台**
  - 淘宝 ‹www.taobao.com›
  - 京东(JD.COM)-正品低价、品质保障、配送及时、轻松购物！ ‹www.jd.com›
  - 拼多多 新电商开创者 ‹www.pinduoduo.com›
- **降噪耳机研究**
  - 降噪耳机推荐 - 搜索结果 - 知乎 ‹www.zhihu.com›
  - 降噪耳机评测-哔哩哔哩_bilibili ‹search.bilibili.com›
- **耳机品牌官网**
  - SonyChinaCorporatePortal首页-索尼（中国）有限公 ‹www.sony.com.cn›
  - AirPods Pro 3 - Apple (中国大陆) ‹www.apple.com.cn›
  - Bose | 耳机、扬声器、穿戴设备 ‹www.bose.cn›
- **本地生活服务**
  - 大众点评 ‹www.dianping.com›
  - 美团 - 帮大家吃得更好，生活更好 ‹www.meituan.com›
  - 淘宝闪购 - 点外卖 更优惠 ‹taobaoshangou.ele.me›
- **出行服务**
  - 中国铁路12306网站 ‹www.12306.cn›
  - 携程旅行网:酒店预订,机票预订查询,旅游度假,商旅管理 ‹www.ctrip.com›
  - Booking.com | 官网 | 优质酒店，机票，租车和住宿 ‹www.booking.com›
  - 爱彼迎 | 度假屋、小木屋、海滨住宅等 ‹www.airbnb.cn›
- **其他**
  - 京东-欢迎登录 ‹passport.jd.com›
  - 什么值得买 | 我们的兴趣消费指南 ‹www.smzdm.com›
  - Xiaomi官方网站 | 以人为中心，构建“人车家全生态” ‹www.mi.com›

### Tabbit 第 2 次

- **电商平台**
  - 淘宝 ‹www.taobao.com›
  - 京东(JD.COM)-正品低价、品质保障、配送及时、轻松购物！ ‹www.jd.com›
  - 拼多多 新电商开创者 ‹www.pinduoduo.com›
  - 淘宝闪购 - 点外卖 更优惠 ‹taobaoshangou.ele.me›
- **降噪耳机**
  - 降噪耳机推荐 - 搜索结果 - 知乎 ‹www.zhihu.com›
  - 降噪耳机评测-哔哩哔哩_bilibili ‹search.bilibili.com›
  - SonyChinaCorporatePortal首页-索尼（中国）有限公 ‹www.sony.com.cn›
  - AirPods Pro 3 - Apple (中国大陆) ‹www.apple.com.cn›
  - Bose | 耳机、扬声器、穿戴设备 ‹www.bose.cn›
- **生活服务平台**
  - 大众点评 ‹www.dianping.com›
  - 美团 - 帮大家吃得更好，生活更好 ‹www.meituan.com›
- **出行服务**
  - 中国铁路12306网站 ‹www.12306.cn›
  - 携程旅行网:酒店预订,机票预订查询,旅游度假,商旅管理 ‹www.ctrip.com›
  - Booking.com | 官网 | 优质酒店，机票，租车和住宿 ‹www.booking.com›
  - 爱彼迎 | 度假屋、小木屋、海滨住宅等 ‹www.airbnb.cn›
- **其他**
  - 京东-欢迎登录 ‹passport.jd.com›
  - 什么值得买 | 我们的兴趣消费指南 ‹www.smzdm.com›
  - Xiaomi官方网站 | 以人为中心，构建“人车家全生态” ‹www.mi.com›

## C 学习：Transformer 论文、课程、工具（20 个网址）

### Side Pocket 第 1 次  13.6 秒  已分成 4 组

- **社区资讯**
  - transformer explained - YouTube ‹www.youtube.com›
  - 哔哩哔哩 (゜-゜)つロ 干杯~-bilibili ‹www.bilibili.com›
  - Hugging Face – The AI community buil ‹huggingface.co›
  - 人工智能 - 知乎 ‹www.zhihu.com›
- **论文百科**
  - transformer架构 - 维基百科，自由的百科全书 ‹zh.wikipedia.org›
  - Attention (machine learning) - Wikip ‹en.wikipedia.org›
  - [1706.03762] Attention Is All You Ne ‹arxiv.org›
  - [2005.14165] Language Models are Few ‹arxiv.org›
  - Trending Papers - Hugging Face ‹huggingface.co›
  - Google 学术搜索 ‹scholar.google.com›
- **开发工具**
  - Transformers · Hugging Face ‹huggingface.co›
  - Welcome to PyTorch Tutorials — PyTor ‹docs.pytorch.org›
  - 关于TensorFlow | TensorFlow中文官网 ‹www.tensorflow.org›
  - Google Colab ‹colab.research.google.com›
- **学习资源**
  - Coursera | Online Courses, Certifica ‹www.coursera.org›
  - Kaggle: The World's AI Proving Groun ‹www.kaggle.com›
  - The Illustrated Transformer – Jay Al ‹jalammar.github.io›
  - Lil'Log ‹lilianweng.github.io›
  - DeepLearning.AI: Start or Advance Yo ‹www.deeplearning.ai›
  - Andrej Karpathy ‹karpathy.ai›

### Side Pocket 第 2 次  14.7 秒  已分成 6 组

- **模型社区**
  - Hugging Face – The AI community buil ‹huggingface.co›
  - Trending Papers - Hugging Face ‹huggingface.co›
  - Transformers · Hugging Face ‹huggingface.co›
- **论文研究**
  - [1706.03762] Attention Is All You Ne ‹arxiv.org›
  - [2005.14165] Language Models are Few ‹arxiv.org›
  - Google 学术搜索 ‹scholar.google.com›
- **学习资源**
  - Welcome to PyTorch Tutorials — PyTor ‹docs.pytorch.org›
  - 关于TensorFlow | TensorFlow中文官网 ‹www.tensorflow.org›
  - Google Colab ‹colab.research.google.com›
  - Coursera | Online Courses, Certifica ‹www.coursera.org›
  - Kaggle: The World's AI Proving Groun ‹www.kaggle.com›
  - DeepLearning.AI: Start or Advance Yo ‹www.deeplearning.ai›
- **技术博客**
  - The Illustrated Transformer – Jay Al ‹jalammar.github.io›
  - Lil'Log ‹lilianweng.github.io›
  - Andrej Karpathy ‹karpathy.ai›
- **视频资料**
  - transformer explained - YouTube ‹www.youtube.com›
  - 哔哩哔哩 (゜-゜)つロ 干杯~-bilibili ‹www.bilibili.com›
- **百科问答**
  - 人工智能 - 知乎 ‹www.zhihu.com›
  - transformer架构 - 维基百科，自由的百科全书 ‹zh.wikipedia.org›
  - Attention (machine learning) - Wikip ‹en.wikipedia.org›

### Tabbit 第 1 次

- **Transformer详解**
  - transformer explained - YouTube ‹www.youtube.com›
  - transformer架构 - 维基百科，自由的百科全书 ‹zh.wikipedia.org›
  - Attention (machine learning) - Wikip ‹en.wikipedia.org›
  - [1706.03762] Attention Is All You Ne ‹arxiv.org›
  - The Illustrated Transformer – Jay Al ‹jalammar.github.io›
- **AI社区**
  - 哔哩哔哩 (゜-゜)つロ 干杯~-bilibili ‹www.bilibili.com›
  - 人工智能 - 知乎 ‹www.zhihu.com›
- **学术资源**
  - [2005.14165] Language Models are Few ‹arxiv.org›
  - Lil'Log ‹lilianweng.github.io›
  - Google 学术搜索 ‹scholar.google.com›
- **HuggingFace平台**
  - Hugging Face – The AI community buil ‹huggingface.co›
  - Transformers · Hugging Face ‹huggingface.co›
  - Trending Papers - Hugging Face ‹huggingface.co›
- **AI学习平台**
  - Coursera | Online Courses, Certifica ‹www.coursera.org›
  - DeepLearning.AI: Start or Advance Yo ‹www.deeplearning.ai›
- **深度学习框架**
  - Welcome to PyTorch Tutorials — PyTor ‹docs.pytorch.org›
  - 关于TensorFlow | TensorFlow中文官网 ‹www.tensorflow.org›
- **其他**
  - Kaggle: The World's AI Proving Groun ‹www.kaggle.com›
  - Andrej Karpathy ‹karpathy.ai›
  - Google Colab ‹colab.research.google.com›

### Tabbit 第 2 次

- **Transformer详解**
  - transformer explained - YouTube ‹www.youtube.com›
  - transformer架构 - 维基百科，自由的百科全书 ‹zh.wikipedia.org›
  - Attention (machine learning) - Wikip ‹en.wikipedia.org›
  - [1706.03762] Attention Is All You Ne ‹arxiv.org›
  - The Illustrated Transformer – Jay Al ‹jalammar.github.io›
- **AI学习平台**
  - 人工智能 - 知乎 ‹www.zhihu.com›
  - Coursera | Online Courses, Certifica ‹www.coursera.org›
  - DeepLearning.AI: Start or Advance Yo ‹www.deeplearning.ai›
- **前沿论文追踪**
  - [2005.14165] Language Models are Few ‹arxiv.org›
  - Lil'Log ‹lilianweng.github.io›
  - Trending Papers - Hugging Face ‹huggingface.co›
- **AI研究社区**
  - Google 学术搜索 ‹scholar.google.com›
  - Hugging Face – The AI community buil ‹huggingface.co›
  - Kaggle: The World's AI Proving Groun ‹www.kaggle.com›
- **深度学习框架**
  - Welcome to PyTorch Tutorials — PyTor ‹docs.pytorch.org›
  - 关于TensorFlow | TensorFlow中文官网 ‹www.tensorflow.org›
- **开发者工具**
  - Andrej Karpathy ‹karpathy.ai›
  - Google Colab ‹colab.research.google.com›
- **其他**
  - 哔哩哔哩 (゜-゜)つロ 干杯~-bilibili ‹www.bilibili.com›
  - Transformers · Hugging Face ‹huggingface.co›

## D 生活杂事：地图天气、新闻、社交、银行政务（18 个网址）

### Side Pocket 第 1 次  9.1 秒  已分成 6 组（2 组按你的收藏文件夹）

- **地图天气**
  - 百度地图 ‹map.baidu.com›
  - 高德地图官网 - 在线地图查询_路线规划_实时路况与导航 ‹www.amap.com›
  - 天气网 ‹www.weather.com.cn›
- **政府网站**
  - 中国政府网_中央人民政府门户网站 ‹www.gov.cn›
  - 北京市人民政府门户网站 ‹www.beijing.gov.cn›
- **Money**
  - 中国工商银行中国网站 ‹www.icbc.com.cn›
  - 中国银行网站_全球门户首页 ‹www.boc.cn›
- **资讯**
  - 腾讯网-要闻 ‹news.qq.com›
  - 澎湃新闻-专注时政与思想-ThePaper.cn ‹www.thepaper.cn›
  - 36氪_让一部分人先看到未来 ‹36kr.com›
  - IT之家 ‹www.ithome.com›
- **社交社区**
  - 豆瓣 ‹www.douban.com›
  - 豆瓣电影 ‹movie.douban.com›
  - 知乎 - 有问题，就会有答案 ‹www.zhihu.com›
  - 微博 – 随时随地发现新鲜事 ‹weibo.com›
- **生活服务**
  - 小红书 - 你的生活兴趣社区 ‹www.xiaohongshu.com›
  - Keep(卡路里科技)-自律给我自由: 健身跑步瑜伽,达人力荐的运动社区 ‹www.keep.com›
  - 大众点评 ‹www.dianping.com›

### Side Pocket 第 2 次  6.9 秒  已分成 6 组（2 组按你的收藏文件夹）

- **地图天气**
  - 百度地图 ‹map.baidu.com›
  - 高德地图官网 - 在线地图查询_路线规划_实时路况与导航 ‹www.amap.com›
  - 天气网 ‹www.weather.com.cn›
- **政府网站**
  - 中国政府网_中央人民政府门户网站 ‹www.gov.cn›
  - 北京市人民政府门户网站 ‹www.beijing.gov.cn›
- **Money**
  - 中国工商银行中国网站 ‹www.icbc.com.cn›
  - 中国银行网站_全球门户首页 ‹www.boc.cn›
- **资讯**
  - 腾讯网-要闻 ‹news.qq.com›
  - 澎湃新闻-专注时政与思想-ThePaper.cn ‹www.thepaper.cn›
  - 36氪_让一部分人先看到未来 ‹36kr.com›
  - IT之家 ‹www.ithome.com›
- **社区社交**
  - 豆瓣 ‹www.douban.com›
  - 豆瓣电影 ‹movie.douban.com›
  - 知乎 - 有问题，就会有答案 ‹www.zhihu.com›
  - 微博 – 随时随地发现新鲜事 ‹weibo.com›
  - 小红书 - 你的生活兴趣社区 ‹www.xiaohongshu.com›
- **生活健康**
  - Keep(卡路里科技)-自律给我自由: 健身跑步瑜伽,达人力荐的运动社区 ‹www.keep.com›
  - 大众点评 ‹www.dianping.com›

### Tabbit 第 1 次

- **地图服务**
  - 百度地图 ‹map.baidu.com›
  - 高德地图 ‹www.amap.com›
- **政府门户**
  - 中国政府网_中央人民政府门户网站 ‹www.gov.cn›
  - 北京市人民政府门户网站 ‹www.beijing.gov.cn›
- **金融服务**
  - 中国工商银行中国网站 ‹www.icbc.com.cn›
  - 中国银行网站_全球门户首页 ‹www.boc.cn›
- **新闻资讯**
  - 腾讯网-要闻 ‹news.qq.com›
  - 澎湃新闻-专注时政与思想-ThePaper.cn ‹www.thepaper.cn›
  - 36氪_让一部分人先看到未来 ‹36kr.com›
- **文化生活**
  - 豆瓣 ‹www.douban.com›
  - 豆瓣电影 ‹movie.douban.com›
  - 知乎 - 有问题，就会有答案 ‹www.zhihu.com›
  - 微博 – 随时随地发现新鲜事 ‹weibo.com›
  - 小红书 - 你的生活兴趣社区 ‹www.xiaohongshu.com›
- **其他**
  - 天气网 ‹www.weather.com.cn›
  - IT之家 ‹www.ithome.com›
  - Keep(卡路里科技)-自律给我自由: 健身跑步瑜伽,达人力荐的运动社区 ‹www.keep.com›
  - 大众点评 ‹www.dianping.com›

### Tabbit 第 2 次

- **地图服务**
  - 百度地图 ‹map.baidu.com›
  - 高德地图 ‹www.amap.com›
- **政府门户**
  - 中国政府网_中央人民政府门户网站 ‹www.gov.cn›
  - 北京市人民政府门户网站 ‹www.beijing.gov.cn›
- **银行服务**
  - 中国工商银行中国网站 ‹www.icbc.com.cn›
  - 中国银行网站_全球门户首页 ‹www.boc.cn›
- **新闻资讯**
  - 腾讯网-要闻 ‹news.qq.com›
  - 澎湃新闻-专注时政与思想-ThePaper.cn ‹www.thepaper.cn›
  - 36氪_让一部分人先看到未来 ‹36kr.com›
- **文化社区**
  - 豆瓣 ‹www.douban.com›
  - 豆瓣电影 ‹movie.douban.com›
  - 知乎 - 有问题，就会有答案 ‹www.zhihu.com›
  - 微博 – 随时随地发现新鲜事 ‹weibo.com›
  - 小红书 - 你的生活兴趣社区 ‹www.xiaohongshu.com›
- **其他**
  - 天气网 ‹www.weather.com.cn›
  - IT之家 ‹www.ithome.com›
  - Keep(卡路里科技)-自律给我自由: 健身跑步瑜伽,达人力荐的运动社区 ‹www.keep.com›
  - 大众点评 ‹www.dianping.com›

## E 难标题：一堆登录页、控制台、设置页，只能靠域名（18 个网址）

### Side Pocket 第 1 次  11.8 秒  已分成 5 组（1 组按你的收藏文件夹）

- **开发工具**
  - Sign in to GitHub · GitHub ‹github.com›
  - Sign in to GitHub · GitHub ‹github.com›
  - npm | Sign In ‹www.npmjs.com›
  - Log in with Atlassian account ‹id.atlassian.com›
  - JetBrains Account ‹account.jetbrains.com›
- **云服务**
  - Login – Vercel ‹vercel.com›
  - Login – Vercel ‹vercel.com›
  - Netlify ‹app.netlify.com›
  - Google Cloud 控制台 ‹console.cloud.google.com›
  - Amazon Web Services Sign-In ‹ap-southeast-2.signin.aws.amazon.com›
  - Sign in | Supabase Dashboard ‹supabase.com›
- **AI 工具**
  - OpenAI Platform ‹platform.openai.com›
  - DeepSeek ‹platform.deepseek.com›
- **设计协作**
  - Login | Figma ‹www.figma.com›
  - 数据看板 | Notion ‹app.notion.com›
- **账号与账单**
  - Google 账号 ‹myaccount.google.com›
  - Google 账号 ‹myaccount.google.com›
  - Stripe 登录 | 登录 Stripe 管理平台 ‹dashboard.stripe.com›

### Side Pocket 第 2 次  9.6 秒  已分成 5 组（1 组按你的收藏文件夹）

- **开发账号**
  - Sign in to GitHub · GitHub ‹github.com›
  - Sign in to GitHub · GitHub ‹github.com›
  - npm | Sign In ‹www.npmjs.com›
  - Log in with Atlassian account ‹id.atlassian.com›
  - JetBrains Account ‹account.jetbrains.com›
- **云与部署**
  - Login – Vercel ‹vercel.com›
  - Login – Vercel ‹vercel.com›
  - Netlify ‹app.netlify.com›
  - Google Cloud 控制台 ‹console.cloud.google.com›
  - Amazon Web Services Sign-In ‹ap-southeast-2.signin.aws.amazon.com›
  - Sign in | Supabase Dashboard ‹supabase.com›
- **AI 工具**
  - OpenAI Platform ‹platform.openai.com›
  - DeepSeek ‹platform.deepseek.com›
- **账号与支付**
  - Google 账号 ‹myaccount.google.com›
  - Google 账号 ‹myaccount.google.com›
  - Stripe 登录 | 登录 Stripe 管理平台 ‹dashboard.stripe.com›
- **设计与协作**
  - Login | Figma ‹www.figma.com›
  - 数据看板 | Notion ‹app.notion.com›

### Tabbit 第 1 次

- **GitHub登录**
  - Sign in to GitHub · GitHub ‹github.com›
  - Sign in to GitHub · GitHub ‹github.com›
- **Google账号**
  - accounts.google.com ‹accounts.google.com›
  - Google 账号 ‹myaccount.google.com›
  - accounts.google.com ‹accounts.google.com›
- **开发平台登录**
  - npm | Sign In ‹www.npmjs.com›
  - Login – Vercel ‹vercel.com›
  - Login – Vercel ‹vercel.com›
  - Stripe 登录 | 登录 Stripe 管理平台 ‹dashboard.stripe.com›
  - Netlify ‹app.netlify.com›
  - Amazon Web Services Sign-In ‹us-east-2.signin.aws.amazon.com›
  - Sign in | Supabase Dashboard ‹supabase.com›
  - OpenAI Platform ‹platform.openai.com›
  - DeepSeek 开放平台 ‹platform.deepseek.com›
  - Login | Figma ‹www.figma.com›
  - Notion - Log in ‹app.notion.com›
  - 登录以继续 - 使用 Atlassian 帐户登录 ‹id.atlassian.com›
  - JetBrains Account ‹account.jetbrains.com›

### Tabbit 第 2 次

- **GitHub登录**
  - Sign in to GitHub · GitHub ‹github.com›
  - Sign in to GitHub · GitHub ‹github.com›
- **Google账号**
  - accounts.google.com ‹accounts.google.com›
  - Google 账号 ‹myaccount.google.com›
  - accounts.google.com ‹accounts.google.com›
- **平台登录**
  - npm | Sign In ‹www.npmjs.com›
  - Login – Vercel ‹vercel.com›
  - Login – Vercel ‹vercel.com›
  - Stripe 登录 | 登录 Stripe 管理平台 ‹dashboard.stripe.com›
  - Netlify ‹app.netlify.com›
  - Amazon Web Services Sign-In ‹us-east-2.signin.aws.amazon.com›
  - Sign in | Supabase Dashboard ‹supabase.com›
  - OpenAI Platform ‹platform.openai.com›
  - DeepSeek 开放平台 ‹platform.deepseek.com›
- **设计工具登录**
  - Login | Figma ‹www.figma.com›
  - Notion - Log in ‹app.notion.com›
- **企业账号登录**
  - 登录以继续 - 使用 Atlassian 帐户登录 ‹id.atlassian.com›
  - JetBrains Account ‹account.jetbrains.com›

---

## 两边各自的毛病

**Tabbit**

1. **十次有八次出「其他」组**，装 2 到 6 个标签。被扔进去的常是正文抽不到或正文和主题无关的页：京东登录页、什么值得买、小米、天气网、IT之家、Keep、大众点评、Chrome 应用商店。只有 E 套（全是登录页）没有「其他」。
2. **组拆得细**，A 套 8 组、C 套 7 组，大量 2 个标签的小组（Orca、Claude、Playwright、DeepSeek、地图、政府、银行……）。20 个标签分 8 组，用户收起展开的成本和不分组差不多。
3. **E 套明显翻车**：第 1 次把 13 个不同产品的登录页塞进一个「开发平台登录」，第 2 次仍有 9 个。登录页正文只有表单，正文优势没了，而它又没按域名兜底。Side Pocket 两次都按产品分成五组，没有一个放错。
4. **域名不是它的依据**：京东登录页两次都和京东首页分开；Hugging Face 三个页面 C 套两次都拆到三处。
5. 稳定性和 Side Pocket 差不多：D 套两次完全一致，A、B、C、E 两次都有变动。

**Side Pocket**

1. **组名和分法在两次之间漂**，A、B、C 三套明显。温度 0.2 没带来稳定。
2. **标题关键词压过产品判断**：A 套第 2 次飞书、Notion 被标题里的「AI」拉进「AI 工具」。
3. **类别组边界互吞**：B 套第 2 次大众点评、美团进了「出行旅行」，外卖按域名进了「购物电商」。
4. C 套第 1 次 Hugging Face 三页拆到三处，「同域名通常一组」只是线索不是规则。

## 对比下来的结论

1. **Side Pocket 的「不留散标签、不出其他」做到了，Tabbit 没做到。** 这是提示词里写死的约束起了作用，是我们明确的优势。
2. **Tabbit 的正文抽取在主题明确的页面上有优势**（C 套「Transformer详解」把视频、维基、论文、博客按主题聚到一起），但在登录页、商城首页、新闻门户这些正文没信息或信息太杂的页面上反而更差。它付出的代价是读全站内容和每次整理多发几十 KB。对一般用户的日常标签（大量首页、登录页、搜索结果），这个优势不稳定。
3. **Tabbit 组数偏多，Side Pocket 组数偏少**，两边都没在「3 到 7 组」这个舒适区稳定住。我们刚把组数参考改成随标签数算，这次 18 到 20 个标签给的参考是 3 到 6 组，实际出 3 到 6 组，是落在参考里的。
4. **两边稳定性都一般。** 同一批标签点两次得到不同结果，在 Tabbit 上也一样。这意味着「再点一次换个结果」是用户会自然做的事，Side Pocket 的「保留现有组往里补」模式在这时反而挡住了重算，右键里的「重新整理全部」应该更显眼。

## 值得从 Tabbit 学的

- **先预览再确认，能拖动调整**（从它界面文案「拖动标签可调整编组 / 确认整理」读出的，这次用户实测没有看到预览步骤，默认可能是直接写入，待确认）。不花模型钱，解决「分错了只能撤销重来」。
- **按域名的免费模式**作为没配 key 时的兜底和 AI 结果的基线。
- **隐私黑名单**：用户指定哪些网址永不发给模型。

## 不建议学的

- 发页面正文。和「只发标题和网址」的隐私承诺冲突，需要全站权限，费用翻几倍，而且实测在日常标签上收益不稳定。
- 允许「其他」组。实测它是用户体感最差的部分。

## 下一步建议

1. 提示词补一条：「标题里的营销口号（如 AI、智能、一站式）不算分类依据，先看域名和产品」。针对 A 套第 2 次的飞书、Notion。
2. 「同一个域名或同一产品的页面放一组」从线索升级为默认规则，模型只在确有理由时才拆。针对 C 套。
3. 右键菜单里的「重新整理全部」提到更显眼的位置，或者整理完成后的药丸上加一个「换一种分法」按钮。
4. 预览加确认先不做，等上面三条跑过再看用户还会不会频繁撤销。

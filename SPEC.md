# WigMatch AI — 项目方案（Muse 提，DeepSeek 做）

## 目的
做一个真实可用的 AI 假发工具站，用于投 AI 工具目录（futuretools、aitools.inc、insidr.ai 等只收 AI 产品的目录），
简介里弱广告带官网 https://www.onhairshow.com/ 。必须是真 AI，不贴假标签。

## 产品
**WigMatch AI — AI Face Shape & Wig Style Finder**
用户上传自拍 → 浏览器本地 AI 检测脸型 + 肤色冷暖 → 推荐假发款式/长度/密度/发色。
照片不上传服务器（隐私卖点，也是目录审核加分项）。

## 技术方案
- 纯静态单页（index.html + 可选 styles.css/app.js），可部署 GitHub Pages，无后端、无 API key、无成本。
- AI：MediaPipe FaceLandmarker（@mediapipe/tasks-vision CDN，468 点面部关键点，浏览器本地推理）。
  - 脸型分类：额头宽/颧骨宽/下颌宽/脸长比例 → oval/round/square/heart/oblong/diamond 六类，阈值写清并可调。
  - 肤色冷暖：采样双颊像素 RGB 均值，按 (R-B) 相对值分 warm/cool/neutral。
- 推荐引擎：每种脸型 → 款式建议（分缝、刘海、层次）、长度、密度、避坑；每种冷暖 → 3 个发色。
- 无照片手动模式：下拉选脸型+冷暖也能出结果（模型加载失败时的兜底）。
- 已有草稿 index.html（Muse 写的骨架），在此基础上完善，不要推倒重来，除非有明显 bug。

## 必须做到
1. 页面英文，标题/meta description 含 AI、face shape、wig 关键词（目录抓取靠这个）。
2. 结果区显示：脸型、冷暖、款式、长度密度、发色、避坑；底部弱广告一句 + 官网链接 + 尺码计算器链接
   （https://onhairshow.github.io/hair-size-calculator/）。
3. 隐私声明：照片只在本地处理。
4. 移动端可用；模型加载/无脸/加载失败都有明确提示。
5. README.md：项目介绍、功能、技术栈、本地运行方法、隐私说明、MIT。
6. 测试：写一个 node 测试脚本 test.mjs，抽脸型分类与冷暖判断为纯函数（或在测试里复制逻辑并注明），
   用构造的关键点比例验证六种脸型各至少一例、冷暖三类各一例，全部通过才算完成。
   如果抽纯函数需要拆 app.js，就拆。
7. 不要编造用户数、评价、奖项；不要提折扣码；退货期如提及写 14 天。

## 验收
- index.html 本地打开（python http.server）无 JS 语法错误（node --check 检查抽出的 JS 或 app.js）。
- node test.mjs 全过，输出贴在最终报告里。
- 文件清单 + 每文件行数。

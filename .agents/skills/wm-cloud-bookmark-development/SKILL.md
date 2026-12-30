---
name: wm-cloud-bookmark-development
description: 维护无名云书签的飞书接入、Vue 页面、Omni、浏览器扩展消息与分浏览器发布流程。
---

# 无名云书签开发

未经用户明确允许，不要构建、打包或运行会触发构建的命令。日常验证可用 `pnpm test --run`、`pnpm typecheck` 和针对改动文件的 ESLint 检查。

- **扩展入口**。在 `src/background` 处理菜单、快捷键和飞书请求。在 `src/contentScripts` 挂载网页浮层，保持 Shadow DOM 样式隔离。相关变更同时检查右键收藏、Omni 快捷键及顶层页面注入。
- **飞书与配置**。在 `src/services/feishu.ts` 处理令牌、查重和多维表格请求。在 `src/logic/settings.ts` 读取活动配置、迁移旧设置和导入备份。校验整份备份后再写入，默认导出不包含 App Secret。缓存和收藏目标须区分不同配置。
- **Vue 界面**。沿用 Vue 3、TypeScript 和 `<script setup>`。新标签页位于 `src/newtab`，Omni 位于 `src/omni`，设置位于 `src/options`。处理搜索时保持加载、空结果和错误状态独立，并防止过期响应更新界面。
- **快捷键文案**。在界面和文档中说明快捷键时，同时展示 Windows 和 macOS 的组合键，使用各平台的键名，并与实际默认绑定保持一致。Omni 设置页和面板共用 `src/omni/constants.ts` 中的快捷键文案。
- **发布与回归**。在 `src/manifest.ts` 和 `package.json` 检查 Chromium 与 Firefox 的权限、后台入口和打包路径。排查扩展运行时问题时，使用已由用户授权生成的产物。用模拟的飞书响应覆盖离线、查重、权限错误和配置切换相关回归。

# AGENTS.md — 网大课程 AI 学习助手（wangda-assistant）

## 项目定位与运行端
- 面向中移网大课程页的 Tampermonkey 用户脚本（源码在 `src/`，构建脚本 `scripts/build.mjs` 输出 `dist/wangda-assistant.user.js`）。
- **目标运行端：仅桌面端（Edge/Chrome 浏览器中移网大课程页）**——不需要移动端（390px）适配，保持窄桌面窗口下悬浮面板不遮挡、不溢出即可。

## 分支与发版铁律
- **纯单主干 `main`**：禁止新建长期 `beta` / `dev` / 带版本号分支；稳定版由 GitHub Release `Latest` 冻结保存，测试版直接在 `main` 上发 `vX.Y.Z-beta.N`（`Pre-release`）。
- **动手前先拉新**：修改前先执行 `git fetch origin` 并与 `origin/main` 对齐。
- **版本号唯一来源**：`package.json` 的 `version`；日常修改只 commit 并记入 `CHANGELOG.md` 的 `[Unreleased]`，未经用户明确确认严禁升版本、打 tag 或发 Release。

## 界面、安全与验收
- 视觉与交互严格遵守 [STYLE.md](./STYLE.md)；所有悬浮样式隔离在脚本作用域内，不污染宿主网大页面样式。
- 不添加自动静音、定时挂机、后台续播或绕过考试/测验的能力；绝不提交真实账号、API Key 或真实学习记录。
- 每次改动完成后必跑全量构建与单测：
  ```bash
  npm run check
  ```

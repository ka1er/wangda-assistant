# 发版规则

- 版本号唯一来源：`package.json`
- 版本格式：`vMAJOR.MINOR.PATCH`，测试版加 `-beta.N`
- 全仓库统一单主干 `main`（不再维护 `beta` 分支）；测试版在 `main` 上打 `vX.Y.Z-beta.N` 并勾选 GitHub `Pre-release`，稳定版通过 Release `Latest` 冻结保存
- 发版前更新 `CHANGELOG.md`，Release 说明写“新增/修复/注意”

直接执行 `npm run build` 生成的 `dist/wangda-assistant.user.js`，其 `@updateURL` / `@downloadURL` 固定指向 `main`。

本地开发用单独的 `网大助手 DEV` 条目（`@version 0.0.0-dev`，不写 `@updateURL`，关闭更新检查），构建后把 `dist` 内容粘进去验证，不要直接改日常使用的正式条目。

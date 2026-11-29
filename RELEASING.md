# 发版规则

- 版本号唯一来源：`package.json`
- 版本格式：`vMAJOR.MINOR.PATCH`，测试版加 `-beta.N`
- 只有 main 测试通过才打 tag 和发 Release
- 发版前更新 CHANGELOG，Release 说明写“新增/修复/注意”

`beta` 是固定的测试分发分支，不按版本命名；测试版验证通过后把提交合回 `main`，再执行下一个测试版。

构建脚本的更新地址由 `WD_CHANNEL` 决定，默认 `main`：

- `main` 上直接 `npm run build`，dist 里的 `@updateURL` / `@downloadURL` 指向 `main`。
- 在 `beta` 分支上用 `WD_CHANNEL=beta npm run build`，地址指向 `beta`。

本地开发用单独的 `网大助手 DEV` 条目（`@version 0.0.0-dev`，不写 `@updateURL`，关闭更新检查），构建后把 `dist` 内容粘进去验证，不要直接改日常使用的正式条目。

# 发版规则

- 版本号唯一来源：`package.json`
- 版本格式：`vMAJOR.MINOR.PATCH`，测试版加 `-beta.N`
- 只有 main 测试通过才打 tag 和发 Release
- 发版前更新 CHANGELOG，Release 说明写“新增/修复/注意”

`beta-channel` 是固定 Beta 分发通道；通过检查后快进至发布提交，保留脚本身份。

构建脚本的更新地址由 `WD_CHANNEL` 决定，默认 `main`：

- `main` 上直接 `npm run build`，dist 里的 `@updateURL` / `@downloadURL` 指向 `main`。
- 需要产出 Beta 包时用 `WD_CHANNEL=beta-channel npm run build`，地址指向 `beta-channel`。

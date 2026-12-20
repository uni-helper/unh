# playground / uni-app x

`playground` 下两个并列的独立示例之一：uni-app x（蒸汽模式）项目，用来体验 `unh` 对 uni-app x 的支持。同级目录 `playground/uni-app/` 是原有的 uni-app 项目，本目录是独立的 uni-app x 项目。

uni-app x 只支持根目录结构，所以这里根目录直接是 `manifest.json`、`pages.json`、`App.uvue`、`main.ts`。`unh.config.ts` 里用 `uniappx: true` 显式开启 uni-app x 支持（当前配置只演示平台别名和 hooks），默认使用 HBuilder V；改成 `uniappx: { sdk: 'hbuilder-x' }` 即可切换到 HBuilder X。`package.json` 按 CLI 要求设置了 `"type": "module"`。

## 运行

默认需要 macOS / Windows 上安装 HBuilder V 5.36+。`unh` 会按 `uniappx.hbuilderV.cliPath` → `HBUILDERV_HOME` → Windows PATH → 默认安装位置的顺序寻找 HBuilder V CLI，也会在启动前自动执行 `cli project open`。

如果 `uniappx.sdk` 设为 `'hbuilder-x'`，则需要 HBuilder X 5.0+，按 `uniappx.hbuilderX.cliPath` → `HX_HOME` → Windows PATH → 默认安装位置查找 CLI，启动前会先执行 `cli open` 再导入项目。

在仓库根目录先构建 `unh`（playground 消费的是 `dist/`）：

```bash
pnpm install
pnpm build
```

然后运行：

```bash
pnpm -C playground/uni-app-x dev                # unh dev，默认 h5，实际执行 cli launch web
pnpm -C playground/uni-app-x dev:mp-weixin      # 需要先在 HBuilder V 中配置微信开发者工具路径
pnpm -C playground/uni-app-x build              # unh build h5，实际执行 cli publish h5（需要登录 HBuilder V）
pnpm -C playground/uni-app-x build:mp-weixin
pnpm -C playground/uni-app-x build:app-android  # 生成本地打包 App 资源（需要 AppID）
```

`pnpm -C playground/uni-app-x dev w` 也会被 `unh.config.ts` 里的别名解析成 `h5`。`dev` 的 `onDevAfter` 会在确认运行就绪后触发一次；`build` 的 `onBuildAfter` 只在构建成功后触发。

更完整的平台映射、配置和实测行为见仓库根目录 [README](../../README.md) 的「uni-app x」章节。

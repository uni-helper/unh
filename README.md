<a href="https://uni-helper.js.org/unh"><img src="https://cdn.jsdelivr.net/gh/uni-helper/unh@main/banner.svg" alt="banner" width="100%"/></a>

# @uni-helper/unh

<p align="center">
  <img src="https://cdn.jsdelivr.net/gh/uni-helper/unh@main/logo.svg" alt="logo" width="256" height="256"/>
</p>

<p align="center">
  <a href="https://github.com/uni-helper/unh/blob/main/LICENSE.md"><img src="https://img.shields.io/github/license/uni-helper/unh?style=for-the-badge&labelColor=005947&color=eee" alt="License"></a>
  <a href="https://github.com/uni-helper/unh/stargazers"><img src="https://img.shields.io/github/stars/uni-helper/unh?style=for-the-badge&labelColor=005947&color=eee" alt="Stars"></a>
  <a href="https://npmx.dev/package/@uni-helper/unh"><img src="https://img.shields.io/npm/v/@uni-helper/unh?style=for-the-badge&labelColor=005947&color=eee" alt="NPM Version"></a>
  <a href="https://npmx.dev/package/@uni-helper/unh"><img src="https://img.shields.io/npm/dm/@uni-helper/unh?style=for-the-badge&labelColor=005947&color=eee" alt="NPM Downloads"></a>
</p>

<p align="center">
  <a href="https://github.com/FliPPeDround"><img src="https://img.shields.io/badge/Author%20%26%20Maintainer-FliPPeDround-blue?style=for-the-badge" alt="Author & Maintainer"></a>
</p>

uni-app 命令的一层封装：普通 uni-app 项目的 `dev` / `build` 前先预生成 `pages.json`、`manifest.json`，再转发给 `uni`；uni-app x 项目通过 HBuilder V 或 HBuilder X CLI 运行和发行。另提供平台别名、hooks、环境变量加载、自动打开开发者工具和小程序部署。

不想看文档？直接问 AI 🤖 <a href="https://deepwiki.com/uni-helper/unh"><img src="https://deepwiki.com/badge.svg" alt="Ask DeepWiki"></a>

> **请考虑持续[赞助](https://afdian.com/a/flippedround)以维持该项目的持续健康发展，非常感谢！🙏**

## 安装

```bash
pnpm i -D @uni-helper/unh
```

项目需要在 `package.json` 中设置 `"type": "module"`。

## 快速开始

把 `package.json` 里的 `uni` 换成 `unh`：

```json
{
  "scripts": {
    "dev": "unh dev",
    "build": "unh build",
    "prepare": "unh prepare",
    "deploy": "unh deploy"
  }
}
```

在项目根目录创建 `unh.config.ts`（可选）：

```ts
import { defineConfig } from '@uni-helper/unh'

export default defineConfig({
  platform: {
    default: 'mp-weixin',
    alias: {
      'h5': ['w', 'h'],
      'mp-weixin': ['wx'],
    },
  },
  env: true,
  mpDevTools: {
    open: true,
  },
})
```

```bash
pnpm dev wx
```

普通 uni-app 项目安装了 `@uni-helper/vite-plugin-uni-pages` 或 `@uni-helper/vite-plugin-uni-manifest` 时，unh 会在 `dev` / `build` 前先触发插件把 `pages.json`、`manifest.json` 写到磁盘。

## 命令

| 命令 | 说明 |
| --- | --- |
| `unh dev [platform]` | 启动开发服务器 |
| `unh build [platform]` | 构建项目 |
| `unh prepare` | 只执行 `hooks.prepare` |
| `unh deploy [targets]` | 部署小程序构建产物，见[部署](#部署) |
| `unh info` | 显示项目信息（`@create-uni/info`） |
| `unh platform` | 列出当前项目可用的平台 |
| `unh -h`、`unh --version` | 帮助信息和版本号 |

- `platform` 省略时取 `platform.default`，也可以写平台别名。
- 其余参数原样透传给 `uni`，如 `unh build mp-weixin --mode uat`；`h5:ssr` 会转成 `-p h5 --ssr`。
- 子进程失败时以非零状态退出，并跳过对应的后置 hook。

## 配置

| 配置 | 说明 |
| --- | --- |
| `platform.default` | 默认平台，默认 `'h5'` |
| `platform.alias` | 平台别名 |
| `hooks` | `prepare`、`dev`、`onDevAfter`、`build`、`onBuildAfter` |
| `env` | 加载环境变量并生成类型声明，默认关闭 |
| `mpDevTools` | 普通 uni-app 项目在 `unh dev` 就绪后自动打开小程序开发者工具 |
| `mpDevTools.path` | 按平台指定开发者工具路径的对象（键为平台名，值为字符串或 `{ mac, windows }`），对 `mp-weixin`、`mp-alipay`、`mp-dingtalk`、`mp-baidu` 生效 |
| `uniappx` | uni-app x 项目开关与配置，设为 `true` 或对象即按 uni-app x 项目处理，默认普通 uni-app |
| `uniappx.sdk` | uni-app x 使用的编辑器 SDK，`'hbuilder-v'`（默认）或 `'hbuilder-x'` |
| `uniappx.hbuilderV.cliPath` | HBuilder V CLI 路径，默认自动探测 |
| `uniappx.hbuilderX.cliPath` | HBuilder X CLI 路径，默认自动探测 |
| `uniappx.hbuilderX.headless` | HBuilder X 无头模式开关：`true` 写入 `startup.ini`，`false` 移除该项并恢复 UI 模式，未配置不处理 |
| `uniappx.path` | uni-app x 项目目录的绝对路径，同时配置时优先于 `uniappx.relativePath` |
| `uniappx.relativePath` | uni-app x 项目目录相对当前工作目录的路径，未配置 `uniappx.path` 时生效 |
| `deploy` | 部署配置，字段同 `@uni-helper/deploy` |

```ts
import { defineConfig } from '@uni-helper/unh'

export default defineConfig({
  hooks: {
    prepare() {},
    dev({ platform, options, envData }) {},
    onDevAfter({ platform, options, envData }) {},
    build({ platform, options, envData }) {},
    onBuildAfter({ platform, options, envData }) {},
  },
  env: {
    root: 'envs',
    usePlatformDir: true,
    prefixes: ['VITE_', 'UNI_'],
    intoProcess: true,
    dts: 'uni-env.d.ts',
  },
  mpDevTools: {
    open: true,
    path: {
      'mp-weixin': {
        mac: '/Applications/wechatwebdevtools.app',
        windows: 'D:\\wechatwebdevtools',
      },
    },
  },
})
```

- `env` 的 `mode` 不能是 `local`。
- `mpDevTools.open` 仅对普通 uni-app 项目生效，使用本次 `dev` 的输出目录，覆盖平台级 `projectPath`。不要求配置 `deploy` 字段、上传私钥或平台凭据，也无需安装仅部署用到的 CI 包；只需按平台准备打开工具本身需要的依赖：`mp-weixin`、`mp-baidu` 只需本机安装对应开发者工具（微信还需在 设置 → 安全设置 中开启服务端口），`mp-alipay`、`mp-dingtalk` 需安装 `minidev`，`mp-toutiao` 需安装 `tt-ide-cli`。工具路径优先通过 `mpDevTools.path` 按平台指定（键为平台名，值为字符串或 `{ mac, windows }`，只读取当前 `dev` 平台和当前操作系统对应的值，macOS 取 `mac`、Windows 取 `windows`；微信、百度填安装目录或 macOS `.app` 目录，支付宝、钉钉填应用路径；无需配置 `deploy`），当前平台或当前系统未配置时兼容回退到 `deploy.<平台>.devToolsInstallPath`。uni-app x 的开发者工具由所选的 HBuilder SDK 启动。
- `autoGenerate` 已废弃，无需配置。

完整文档见 [uni-helper.js.org/unh](https://uni-helper.js.org/unh)。

## uni-app x

在 `unh.config.ts` 中配置 `uniappx`（对象或 `true`）时按 uni-app x 项目处理，未配置或设为 `false` 时为普通 uni-app 项目。默认使用 HBuilder V，可以通过 `sdk` 切换为 HBuilder X：

```ts
export default defineConfig({
  uniappx: true,
})
```

```ts
export default defineConfig({
  uniappx: {
    sdk: 'hbuilder-x',
  },
})
```

uni-app x 项目和普通项目一样需要 `"type": "module"`，`dev` / `build` 前也会预生成配置文件，再按 `uniappx.sdk` 调用对应编辑器的 CLI 运行和发行：

- `'hbuilder-v'`（默认）：通过 [HBuilder V CLI](https://doc.dcloud.net.cn/hbuilderv/cli/) 运行和发行，需要 macOS 或 Windows 与 HBuilder V 5.36+；仅支持蒸汽模式（vapor）
- `'hbuilder-x'`：通过 [HBuilder X CLI](https://hx.dcloud.net.cn/cli/README) 运行和发行，需要 HBuilder X 5.0+，支持 VDOM 项目（蒸汽模式需使用支持该模式的版本）；Linux 上使用 HBuilder X Linux CLI 时需显式配置 `cliPath`
- 按平台要求登录 DCloud 账号，微信平台需配置微信开发者工具路径

### 平台

| unh 平台 | `unh dev` | `unh build` |
| --- | --- | --- |
| `h5`（别名 `web`） | `launch web` | HBuilder V：`publish h5`；HBuilder X：`publish web` |
| `h5:ssr` | 不支持 | HBuilder V：`publish h5 --ssr true`；HBuilder X：`publish web --ssr true` |
| `mp-weixin` | `launch mp-weixin` | `publish mp-weixin` |
| `app-android`、`app-ios`、`app-harmony` | `launch <平台>` | `publish <平台> --type appResource` |

```bash
unh dev web --browser Edge
unh dev mp-weixin --compile true
unh build h5:ssr -m=uat
unh build mp-weixin --version 1.2.3
```

- 平台名紧跟 `dev` / `build`，省略时用 `platform.default`；`web` 视作 `h5`，hooks 和环境变量使用解析后的平台名。
- `-m`、`--mode` 只用于加载环境变量。
- 其余参数透传给所选编辑器的 CLI；`--project`、`--platform`、`--type`、`--ssr` 由 unh 管理，不要手动传入。
- Web 不支持 `--compile true`；微信发行的 `--version` 指定上传版本号。
- HBuilder V 的 Web 端未传 `--browser` 时会自动探测本机浏览器；HBuilder X 保持默认内置浏览器（`Built`），需要时手动传 `--browser`。
- HBuilder X 在启动和导入项目前会先执行 `cli open`，未开启[无头模式](#无头模式)时会启动 HBuilder X 窗口。

### CLI 路径

未配置时按 `uniappx.sdk` 自动探测对应的 CLI；显式配置的路径不存在时会直接报错。

- HBuilder V：`uniappx.hbuilderV.cliPath` → 环境变量 `HBUILDERV_HOME`（HBuilder V 的 `bin` 目录）→ Windows PATH → 默认安装位置
- HBuilder X：`uniappx.hbuilderX.cliPath` → 环境变量 `HX_HOME`（HBuilder X 的 `cli` 所在目录）→ Windows PATH → 默认安装位置（macOS 为 `/Applications/HBuilderX.app/Contents/MacOS/cli` 或 Alpha 版，Windows 为安装目录下的 `cli.exe`）

```ts
export default defineConfig({
  uniappx: {
    sdk: 'hbuilder-x',
    hbuilderX: {
      cliPath: {
        mac: '/Applications/HBuilderX.app/Contents/MacOS/cli',
        windows: 'C:\\HBuilderX\\cli.exe',
      },
    },
  },
})
```

Linux 仅支持 HBuilder X CLI，需要将 `uniappx.hbuilderX.cliPath` 配置为 CLI 文件路径字符串（或设置 `HX_HOME`），没有默认探测路径。

### 无头模式

HBuilder X 5.36+ 支持无头模式：不打开图形界面，仅保留 CLI 能力，适合无图形界面的服务器、容器和 CI。`uniappx.hbuilderX.headless` 的作用：

- `true`：在 HBuilder X CLI 同目录写入 `startup.ini`（macOS 为 `HBuilderX.app/Contents/MacOS/startup.ini`，Windows 为安装目录下的 `startup.ini`），在 `[General]` 段添加或更新 `HBUILDERX_CLI_HEADLESS=true`
- `false`：从 `startup.ini` 的 `[General]` 段删除 `HBUILDERX_CLI_HEADLESS` 项，移除后文件没有其他内容时删除 `startup.ini`，用于关闭之前开启过的无头模式
- 未配置：不修改或删除已有的 `startup.ini`

```ini
[General]
HBUILDERX_CLI_HEADLESS=true
```

```ts
export default defineConfig({
  uniappx: {
    sdk: 'hbuilder-x',
    hbuilderX: {
      // true 开启无头模式；false 关闭并从 startup.ini 中移除该项
      headless: true,
    },
  },
})
```

- 已有的 `startup.ini` 会保留其他内容，仅添加、更新或删除该项；修改后需要重启 HBuilder X（`cli open`）才会生效。
- 无头模式与 UI 模式互斥：开启后双击 HBuilder X 不会启动图形界面，将 `headless` 设为 `false` 或手动移除 `startup.ini` 后重启即可恢复 UI 模式。
- Linux 版 CLI 本身即无头运行，无需配置，`headless` 在 Linux 上不生效。

### 项目目录

默认使用执行 `unh` 时的当前工作目录作为 uni-app x 项目目录（`manifest.json` 需位于该目录）。项目不在当前目录时可二选一配置，同时配置时 `path` 优先：

```ts
export default defineConfig({
  uniappx: {
    // 项目目录的完整绝对路径
    path: '/Users/me/apps/uni-app-x',
  },
})
```

```ts
export default defineConfig({
  uniappx: {
    // 相对当前工作目录的路径，例如在仓库根目录执行、项目位于 src 下
    relativePath: 'src',
  },
})
```

HBuilder CLI 的 `--project`、项目导入、运行状态查询和构建产物检测都基于解析后的项目目录；显式配置的目录不存在时直接报错。

`dev` 就绪后执行一次 `onDevAfter`，`build` 成功后执行 `onBuildAfter`；无法确认成功时以非零状态退出。

## 部署

`unh deploy` 基于 [`@uni-helper/deploy`](https://github.com/uni-helper/deploy) 上传体验版、生成预览二维码或打开开发者工具。

```bash
unh deploy                # 上传体验版
unh deploy wx             # 指定平台，支持别名和逗号分隔
unh deploy preview wx     # 指定动作
```

| 动作 | 说明 |
| --- | --- |
| `upload`（默认） | 上传代码作为体验版 |
| `preview` | 上传代码作为开发版并生成预览二维码 |
| `open` | 打开小程序开发者工具 |

支持平台：`mp-weixin`、`mp-alipay`、`mp-toutiao`、`mp-baidu`、`mp-jd`、`mp-dingtalk`。其中 `mp-jd` 不支持 `open` 和 `mpDevTools.open`。

常用选项：`-p, --platform`、`-a, --action`、`--cwd`、`--config`、`--app-version`、`--desc`、`--project-path`。

按平台安装官方 CI 包，例如微信：

```bash
pnpm i -D miniprogram-ci
```

配置写在 `unh.config.ts` 的 `deploy` 字段，与 `@uni-helper/deploy` 完全一致：

```ts
export default defineConfig({
  deploy: {
    'mp-weixin': {
      appid: 'wx1234567890',
      privateKeyPath: 'key/private.appid.key',
    },
  },
})
```

uni-app x 的微信产物默认从 `unpackage/dist/build/mp-weixin` 读取，部署前先执行 `unh build mp-weixin`。完整配置见 [`@uni-helper/deploy`](https://github.com/uni-helper/deploy)。

## API 参考

`defineConfig(config)` 原样返回配置，用于类型提示。从包入口导出的类型：`UniHelperConfig`、`HookOptions`、`PlatformAlias`、`CliPathConfig`、`ManifestOptions`、`HBuilderConfig`、`HBuilderXConfig`、`UniAppXConfig`、`UniAppXSDK`。

## 参与贡献

项目结构、本地调试和提交规范见 [CONTRIBUTING.md](./CONTRIBUTING.md)。

## 许可证

[MIT](./LICENSE.md)

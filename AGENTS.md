# unh

`@uni-helper/unh` 是 uni-app 命令的一层封装：普通 uni-app 项目的 `dev` / `build` 前先在子进程里触发 vite 插件把 `pages.json`、`manifest.json` 生成到磁盘，再转发成 `uni dev -p <platform>` / `uni build -p <platform>`；uni-app x 项目改为通过 HBuilder V 或 HBuilder X CLI 运行和发行。两条路径都会在前后插入自定义 hook。另有 `unh deploy`，基于 `@uni-helper/deploy` 上传小程序体验版。

## 项目

- **语言与类型**：TypeScript，`tsconfig.json` 开 `strict` + `strictNullChecks`，`noEmit: true`，`moduleResolution: "Bundler"`，路径别名 `@/*` → `src/*`（tsdown 与 vitest 各自解析，运行时不生效）。`resolveJsonModule` 打开，`src/cli/run.ts` 直接从 `../../package.json` 读 `version`。
- **Node / pnpm**：`.node-version` 是 `26`，`packageManager` 是 `pnpm@12.18.0`。`package.json` 没有 `engines` 和 `devEngines`，这两个版本只约束开发环境。
- **构建**：tsdown（catalog `cli`）。`tsdown.config.ts` 有两个 entry（`index: 'src/index.ts'`、`cli: 'src/cli/index.ts'`），`dts: true`、`fixedExtension: true`、`clean: true`，产物是 `dist/index.mjs`、`dist/index.d.mts`、`dist/cli.mjs`、`dist/cli.d.mts`。
- **发布面**：`exports` 只有 `.`（`./dist/index.mjs`）和 `./package.json`；`bin` 是 `unh` → `dist/cli.mjs`；`files: ["dist"]`；`sideEffects: false`；`prepublishOnly` 先跑 `pnpm build`。运行时导出只有 `defineConfig`，类型导出 `UniHelperConfig`、`HookOptions`、`PlatformAlias`、`CliPathConfig`、`ManifestOptions`、`HBuilderConfig`、`HBuilderXConfig`、`UniAppXConfig`、`UniAppXSDK`（由 `src/config/index.ts` 的 `export * from './types'` 带出）。
- **依赖**：全部走 `pnpm-workspace.yaml` 的 catalog，`package.json` 里写 `catalog:`。catalog 的分工：默认 catalog 放主包运行时依赖，`cli` 放构建与 lint 工具，`testing` 放 vitest，`types` 放 `@types/*`，`uni-app` 放 playground 整套 uni-app 依赖（`@dcloudio/*` 必须用同一份快照，`vue`、`vite` 跟着编译器版本走）。新增依赖先看能不能塞进现有 catalog，不要在 `package.json` 里写具体版本。`unh deploy` 和启用 `mpDevTools.open` 的 `unh dev` 按需加载 `@uni-helper/deploy`。
- **workspace**：`pnpm-workspace.yaml` 的 `packages` 只有 `playground/uni-app` 和 `playground/uni-app-x` 两个示例（后者默认通过 HBuilder V CLI 运行，可通过 `uniappx.sdk` 切换 HBuilder X）；发布包在仓库根目录。
- **发布**：`bumpp` 升版本打 `v*` tag，`.github/workflows/release.yml` 复用 `sxzz/workflows` 的 release 工作流（`publish: true`，OIDC）。
- **使用前提**：项目只支持 ESM，`assertEsmProject()` 在 CLI 入口做检查，非 ESM 直接 `process.exit(1)`。

## Commands

```bash
pnpm install                            # 安装依赖（根 + playground）
pnpm dev                               # tsdown --watch ./src，持续重建 dist
pnpm build                             # 产出 dist/*.mjs 与 dist/*.d.mts
pnpm lint                              # eslint .（含 markdown）
pnpm lint:fix                          # eslint --fix
pnpm test                              # vitest，watch 模式
pnpm vitest run                        # 只跑一遍
pnpm vitest run test/deploy.test.ts    # 只跑单个文件
pnpm typecheck                         # tsc，只做类型检查不出产物
pnpm -C playground/uni-app run dev           # unh dev，uni-app 示例默认平台 mp-weixin
pnpm -C playground/uni-app run dev:mode      # unh dev --mode dev
pnpm -C playground/uni-app run build         # unh build
pnpm -C playground/uni-app run build:mode    # unh build --mode uat
pnpm -C playground/uni-app run type-check    # vue-tsc --noEmit
pnpm -C playground/uni-app-x run dev         # uni-app x 示例：unh dev，默认 h5，实际执行 HBuilder V cli launch web
pnpm -C playground/uni-app-x run build       # uni-app x 示例：unh build，实际执行 cli publish h5（需登录 HBuilder V）
pnpm release                           # bumpp：升版本 + commit + tag + push（维护者用）
```

CI（`.github/workflows/ci.yml`）只有一个 `test` job，矩阵是 ubuntu / macos / windows × Node.js 22 / 24 / 26，依次跑 `build` → `lint` → `test` → `typecheck`。

## Architecture

| 文件 | 职责 |
| --- | --- |
| `src/index.ts` | 包的唯一入口，`export * from './config'`。新增对外导出必须经过这里，否则消费者拿不到。 |
| `src/cli/index.ts` | `bin` 入口（带 shebang）。调用 `src/cli/run.ts` 的 `runCli()`，统一处理异步错误。后者读取配置、解析 uni-app x 项目目录、按 `config.uniappx` 决定项目类型并检查 ESM，用 cac 注册命令后显式等待 `runMatchedCommand()`。 |
| `src/cli/config.ts` | `loadCliConfig()` 用 unconfig 读 `unh.config` 并返回本次命令的配置，遇到 `autoGenerate` 时输出废弃警告。配置、是否 uni-app x 与项目目录通过 `CliContext` 传递。 |
| `src/cli/commands/` | `compile.ts` 统一处理 dev / build 的平台、环境变量和钩子。其余文件处理部署、平台清单与中文帮助。prepare 和 info 直接在 `run.ts` 里调用安装钩子和 `runPkg()`。 |
| `src/logics/` | 不接触 cac 的逻辑层。`project.ts` 解析 `uniappx.path` / `uniappx.relativePath`（同时配置时 path 优先，默认当前工作目录）。项目类型完全由 `config.uniappx` 决定，不解析 manifest.json 判断项目类型或蒸汽平台。`hbuilder/` 管理 HBuilder V / HBuilder X 的 SDK 选择、CLI 路径和参数、项目导入、运行状态和产物检查，以及 HBuilder X 无头模式（`headless.ts` 按 `hbuilderX.headless` 操作 CLI 同目录的 `startup.ini`：`true` 写入配置项，`false` 移除配置项并在文件为空时删除文件，未配置不处理，Linux 跳过）。 |
| `src/logics/cli.ts` | `executeUniCommandOnDev` 和 `executeUniCommandOnBuild` 负责普通 uni-app 的子进程。开发时通过回调传出小程序输出目录；子进程在就绪前退出或启动失败时 reject；构建失败或非零退出时抛错。`getRawOptions(argv, platform)` 跳过选项值并删除平台位置参数。 |
| `src/logics/pregen.ts` | `preGenerateConfigFiles(platform)`：`process.execPath --input-type=module -e '<script>'` 起子进程跑 vite `resolveConfig`，让插件在 `configResolved` 里写盘；env 注入 `UNI_PLATFORM`（`@uni-helper/uni-env` 在模块导入时就读它），`h5:ssr` 按 `h5` 注入，否则 pages.json 会被写成非法的 `#ifdef H5:SSR`；`UNI_OUTPUT_DIR` 注入到独立临时目录下的 `dist/<platform>` 并在结束后清理（uni-mp-vite 的 `config` 钩子会清空 `UNI_OUTPUT_DIR`，多嵌套一层让 `../.sourcemap`、`../cache` 等派生目录也留在临时目录内），不能删这段隔离。没装 pages / manifest 插件直接 return。装了 manifest 插件时先给 `manifest.json` 写一个 `{}` 占位（uni-app 5.x 在插件工厂阶段就读它），插件没覆盖就删掉；预生成失败只警告。 |
| `src/logics/deploy.ts` | `resolveDeployPlatforms`、`resolveDeployAction`、`splitDeployTargets`、`resolveDeployConfigFile`、`reportDeployResults`。平台名先过 `resolvePlatformAlias`，再对着 `DEPLOY_PLATFORMS` 校验；动作缺省是 `upload`。 |
| `src/logics/esm.ts` | `assertEsmProject()`：`loadPackageJSONSync(process.cwd())` 的 `type` 不是 `module` 就报错退出，CJS 会让 vite 走废弃的 CJS Node API，预生成必挂。 |
| `src/logics/composeCommand.ts` | `runPkg` 按 `npm_config_user_agent` 选 `pnpm dlx` / `yarn dlx` / `bun x` / `npx`，并给非 yarn1 的包名补 `@latest`；启动失败、被信号终止或非零退出时抛错。`composeUniArgs` 通过 `resolveUniPlatform` 生成参数数组。`formatCommand` 仅用于脱敏回显。 |
| `src/logics/env.ts` | `loadEnv(platform, mode, envConfig)`：按顺序找 `.env`、`.env.local`、`.env.<mode>`、`.env.<mode>.local`（`usePlatformDir` 时插一层平台子目录），按 `prefixes` 过滤，`expand` 后按需写进 `process.env` 并生成 dts。 |
| `src/logics/platform.ts` | `resolvePlatformAlias`：线性扫 `alias`，字符串和数组都支持，未命中返回原值，不校验是否属于 `PLATFORM`。`resolveUniPlatform`：把 unh 平台名翻成 uni 能认的 `{ platform, args }`，`h5:ssr` → `{ platform: 'h5', args: ['--ssr'] }`，其余原样返回。 |
| `src/logics/terminal.ts` | `formatUniDevOutput` 重写 uni 的终端输出（例如把 `Watching for changes` 换成带时间戳的 `hmr update`，重排 `ready in` 那段），匹配成功后通过回调传出目录；`createHBuilderDevOutputProcessor` 逐行处理 HBuilder CLI（HBuilder V / HBuilder X）的 dev 输出，去掉 `HH:mm:ss.SSS ` 时间前缀、套用 `HBUILDER_SKIP_OUTPUTS` 并复用同一套 vite / `ready in` 样式。去 ANSI 用 `node:util` 的 `stripVTControlCharacters`，不要引第三方包。 |
| `src/logics/devtools.ts` | `openMPDevtools`：`mpDevTools.open` 为真时动态加载 `@uni-helper/deploy`，调 `open()` 打开开发者工具；产物目录用本次 dev 输出目录覆盖平台级 `projectPath`，其余配置沿用 `deploy` 字段与 `.env`。 |
| `src/constants/platform.ts` | `PLATFORM_DESCRIPTIONS` 保存平台中文说明，`Platform` 与普通项目的 `unh platform` 清单均从这里派生。 |
| `src/constants/deploy.ts` | 根据部署 SDK 的平台与动作类型维护中文标签，派生命令帮助和校验清单。这里只导入类型，避免提前加载 SDK。 |
| `src/constants/terminal.ts` | `TERMINAL_SKIP_OUTPUTS`（整段丢弃的输出）、`HBUILDER_SKIP_OUTPUTS`（HBuilder CLI 额外丢弃的编译提示）与 `TERMINAL_DEV_FLAG`（`'ready in'`）。 |
| `src/config/` | `defineConfig`（原样返回参数）与 `UniHelperConfig` 等对外类型，配置项默认值的注释都写在类型上。`mpDevTools` 只有 `open` 开关且仅普通 uni-app 生效，工具路径与平台凭据复用 `deploy` 字段；`uniappx` 为对象或 `true` 时按 uni-app x 处理，`uniappx.sdk` 选择编辑器 SDK（默认 `'hbuilder-v'`，可设 `'hbuilder-x'`），`uniappx.hbuilderV.cliPath`、`uniappx.hbuilderX.cliPath`、`uniappx.hbuilderX.headless`、`uniappx.path`、`uniappx.relativePath` 在其中生效。`autoGenerate` 类型还在但标了 `@deprecated`，留着只为兼容。 |
| `src/utils/` | `formatTime12Hour`、`logger`（consola，关掉日期）。`findSoftware.ts` 仅用于 Windows，查注册表（PowerShell `-EncodedCommand`）和兼容性助手，输出按 GBK 解码。 |

`runCli` 先读配置并解析 uni-app x 项目目录（`uniappx.path` 为绝对路径，`uniappx.relativePath` 相对当前工作目录拼接，同时配置时 path 优先），再校验 ESM；`config.uniappx` 为对象或 `true` 时按 uni-app x 处理，否则为普通 uni-app。普通 uni-app 的 `unh dev` / `unh build` 顺序为解析平台（含别名）→ 加载 env → `composeUniArgs` → `preGenerateConfigFiles` → 前置 hook → 执行 uni 命令 → 后置 hook。uni-app x 先解析 SDK、校验参数与对应 CLI 路径，按需写入或移除 HBuilder X 无头模式配置，再加载 env，随后同样执行 `preGenerateConfigFiles`、前置 hook 与 HBuilder CLI 命令。

几个改动时容易踩的点：

- **dev 和 build 执行子进程的方式不同。** `executeUniCommandOnDev` 用 `stdio: 'pipe'`，在 stdout 里匹配到 `ready in` 就 resolve，`onDevAfter` 因此只触发一次；子进程在就绪前退出或启动失败时 reject。`executeUniCommandOnBuild` 用 `cross-spawn` 的 `sync` + `stdio: 'inherit'`，命令失败或非零退出时抛错，成功结束后才跑 `onBuildAfter`。
- **预生成必须在此之前设置 `UNI_PLATFORM`。** `@uni-helper/uni-env` 在模块导入时就把平台定成常量，所以 `pregen.ts` 把它塞进子进程的 env，父进程不共享。
- **子进程 env 里强制写了 `FORCE_COLOR: true` 和 `UNI_HBUILDERX_LANGID: 'zh-CN'`**，改这块会影响 uni 的输出格式和语言。
- **执行命令时保留原始参数数组**，含空格的值也只占一个参数。回显使用脱敏后的字符串。
- **剥离平台参数时使用用户输入的原名**。`getRawOptions(argv, platform)` 跳过选项值并删除平台位置参数，选项写在平台前也不会重复传递平台。uni-app x 仍要求平台名紧跟在命令后面，`runCli` 会在 `argv[3]` 不一致时报错。
- **HBuilder V 与 HBuilder X 的 CLI 差异集中在 `hbuilder/`。** 两者的 `launch` / `publish` 参数基本一致，但 HBuilder X 启动前要先执行 `cli open`，Web 发行用 `publish web`（HBuilder V 用 `publish h5`），并且默认内置浏览器不需要自动注入 `--browser`。CLI 路径按 SDK 分别探测：HBuilder V 用 `HBUILDERV_HOME` 和 `bin/cli`、`bin/cli.cmd`，HBuilder X 用 `HX_HOME` 和 `cli`、安装目录下的 `cli.exe`；Linux 仅允许显式配置 HBuilder X CLI。HBuilder X 无头模式（5.36+）由 CLI 同目录的 `startup.ini` 控制（`[General]` 段 `HBUILDERX_CLI_HEADLESS=true`），修改后需重启 HBuilder X，且与 UI 模式互斥；`headless: false` 会移除该项，未配置不改动已有文件；Linux CLI 本身即无头，无需配置。
- **部署 SDK 是动态 import 的**（`handleDeployCommand` 与 `openMPDevtools` 里 `await import('@uni-helper/deploy')`），别把它挪到文件顶层，否则每个 `unh dev` 都要加载二维码相关依赖。部署失败走 `process.exitCode = 1`，不抛异常。
- **`loadEnv` 里 `mode === 'local'` 直接抛错**，这是 dotenv 的模式名冲突，不是 bug。
- **`openMPDevtools`** 要求 `mpDevTools.open` 为真且当前平台以 `mp` 开头。自动打开和提示列表均排除只支持上传和预览的 `mp-jd`。它先调 SDK 的 `loadConfig` 读取 `deploy` 字段与环境变量，再把本次 dev 输出目录写进对应平台的 `projectPath`（覆盖平台级配置），并按 `mpDevTools.path[deployPlatform]`（支持字符串或 `{ mac, windows }`，按当前系统取）优先、`deploy.<平台>.devToolsInstallPath` 兜底写入 `devToolsInstallPath`，然后调 `open({ configFile: false, ... })`；SDK 的 `open` 走 `ci.init('open')`，只加载打开工具本身需要的依赖，不要求 `deploy.<平台>` 配置或上传凭据。`open` 失败不 reject 而是返回 `success: false`，需检查返回结果并打 warn。

## Conventions

- **注释和文档一律写中文**，对外配置项在类型上用 JSDoc 写清默认值和副作用，不要复述代码。
- **lint** 用 `@antfu/eslint-config`（`type: 'lib'`、`pnpm: true`），忽略 `playground`。不要用 `eslint-disable` 绕过规则。markdown 也在检查范围内，README 和 CONTRIBUTING 的代码块会被一起 lint。
- **`dist/` 不进 git**（在 `.gitignore` 里），由 `pnpm build` 和 `prepublishOnly` 产出。playground 读的就是 `dist/`，改完 `src/` 先构建。
- **提交信息**遵循 Conventional Commits，实际用过 `chore` / `refactor` / `feat` / `docs` / `fix` / `ci` / `test`。仓库不挂 git hook，提交前自己跑 `pnpm lint`、`pnpm typecheck`、`pnpm test`、`pnpm build`。
- **子进程统一用 `cross-spawn`**，不要换成 `node:child_process`：`uni`、`pnpm dlx` 在 Windows 上都是 `.cmd` / `.bat`，原生 `spawn` 直接调会失败。`executeUniCommandOnDev` 还需要按 chunk 监听 stdout（多行正则匹配 + 在 `ready in` 处 resolve），`tinyexec` 这类行级异步迭代器替不了。
- **依赖版本只改 `pnpm-workspace.yaml` 的 catalog 条目**，不要在 `package.json` 里写死具体版本。
- **测试用 mock 隔离外部进程**（`cross-spawn`、`local-pkg`、`unconfig`、`@uni-helper/deploy`），不要改成真起子进程或真发请求。`test/cli-run.test.ts` 从 cac 入口验证命令执行流程。
- **改配置项或命令行为**要同步 `README.md`；文档站正文在另一个仓库 [uni-helper/website](https://github.com/uni-helper/website) 的 `content/unh/`。

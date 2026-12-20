# 参与贡献

感谢你对 `@uni-helper/unh` 的兴趣。本文介绍怎么把仓库跑起来、代码放在哪、提交前要做哪些检查。

## 前置条件

| 依赖 | 版本 | 位置 |
| --- | --- | --- |
| Node.js | 26 | `.node-version` |
| pnpm | 12.18.0 | `package.json` 的 `packageManager` |

`package.json` 没有 `engines`，这两个版本只约束开发环境，不影响使用方。建议开 corepack 自动切版本：`corepack enable`。

## 仓库结构

```text
.
├── src/
│   ├── cli/                    # CLI 入口、命令实现、配置加载
│   │   ├── index.ts            # bin 入口，统一处理异步错误
│   │   ├── run.ts              # 用 cac 注册并执行命令
│   │   ├── config.ts           # 按次加载 unh.config.ts
│   │   ├── types.ts            # 编译阶段和命令上下文
│   │   └── commands/           # compile（dev / build）、deploy、platform、help
│   ├── config/                 # defineConfig 与 UniHelperConfig 等对外类型
│   ├── constants/              # 平台清单、终端输出过滤规则、部署平台与动作
│   ├── logics/                 # 平台别名、uni 子进程、env、预生成、部署、ESM 校验
│   │   └── hbuilder/           # uni-app x 平台、参数、路径、输出和子进程管理
│   └── utils/                  # 时间格式化、logger 与 Windows 安装路径探测
├── test/                       # vitest 用例
├── playground/                 # 集成示例（workspace 成员，不发布）
│   ├── uni-app/                # uni-app 示例
│   └── uni-app-x/              # uni-app x 示例（默认通过 HBuilder V CLI 运行和发行，可切换 HBuilder X）
├── tsdown.config.ts            # 构建配置
├── vitest.config.ts            # 把 @ 别名指向 src
├── pnpm-workspace.yaml         # workspace 与 catalog
└── package.json
```

`dist/` 由 `pnpm build` 生成，已在 `.gitignore` 里，不提交。

## 本地开发

```bash
pnpm install        # 安装依赖（根和 playground）
pnpm dev            # tsdown --watch src，改完自动重建 dist
pnpm build          # 产出 dist/index.mjs、dist/cli.mjs 和对应的 .d.mts
```

`playground/` 下有两个并列的独立示例：`playground/uni-app/` 是真实的 uni-app 项目，`playground/uni-app-x/` 是 uni-app x（蒸汽模式）项目（`unh dev/build` 默认通过 HBuilder V CLI 执行，需要本机装有 HBuilder V 5.36+；在 `unh.config.ts` 中设置 `uniappx.sdk: 'hbuilder-x'` 会改用 HBuilder X 5.0+ 的 CLI）。两者都通过 `workspace:*` 引用本包并读 `dist/`，所以改完 `src/` 要先跑 `pnpm dev` 或 `pnpm build` 才能看到效果。

```bash
pnpm -C playground/uni-app run dev         # unh dev，uni-app 示例的默认平台是 mp-weixin
pnpm -C playground/uni-app run dev:mode    # unh dev --mode dev
pnpm -C playground/uni-app run build       # unh build
pnpm -C playground/uni-app run build:mode  # unh build --mode uat
pnpm -C playground/uni-app run type-check  # vue-tsc --noEmit
pnpm -C playground/uni-app-x run dev       # uni-app x 示例：unh dev，默认 h5，默认执行 HBuilder V cli launch web
pnpm -C playground/uni-app-x run build     # uni-app x 示例：unh build，默认执行 HBuilder V cli publish h5（需登录 HBuilder V）
```

`playground/uni-app/unh.config.ts` 打开了 hooks 和 env，验证这几块功能时改它；`mpDevTools.open` 依赖部署 SDK 与 `deploy` 字段配置，验证时再临时打开。`playground/uni-app-x/unh.config.ts` 演示平台别名和 hooks。

## 依赖版本管理

依赖版本都写在 `pnpm-workspace.yaml`，`package.json` 里只写 `catalog:` 或 `workspace:`，不要直接写版本号。五个 catalog 各管一段：

| catalog | 内容 |
| --- | --- |
| 默认 `catalog` | 主包运行时依赖，如 `cac`、`dotenv`、`cross-spawn` |
| `cli` | 构建与 lint 工具，如 `tsdown`、`eslint`、`typescript` |
| `testing` | `vitest` |
| `types` | `@types/*` |
| `uni-app` | playground 整套 uni-app 依赖；`@dcloudio/*` 必须用同一份快照，`vue`、`vite` 跟着编译器版本走 |

升级依赖改对应 catalog 条目，然后跑 `pnpm install` 重新生成 lockfile。pnpm 12 会把低于最小发布年龄的版本记进 `minimumReleaseAgeExclude`，等版本过了一定时间可以删掉那条。

## 测试与检查

```bash
pnpm test                              # vitest，watch 模式
pnpm vitest run                        # 只跑一遍
pnpm vitest run test/deploy.test.ts    # 只跑单个文件
pnpm typecheck                         # tsc，只做类型检查不出产物
pnpm lint                              # eslint .
pnpm lint:fix                          # eslint --fix
```

CI（`.github/workflows/ci.yml`）只有一个 `test` job，矩阵是 ubuntu、macos、windows × Node.js 22 / 24 / 26，依次跑 `build` → `lint` → `test` → `typecheck`。CI 里 vitest 检测到环境后只跑一遍，不进 watch。

### 测试说明

`vitest.config.ts` 把 `@` 别名指向 `src`，测试里可以直接 `import ... from '@/logics'`。用例按被测模块分文件，外部依赖都 mock 掉，不启动真实进程：

- `test/deploy.test.ts`、`test/deploy-command.test.ts`：部署平台/动作解析与命令组装，`@uni-helper/deploy` 的 `deploy` 用 mock 替换。
- `test/pregen.test.ts`：mock `cross-spawn` 和 `local-pkg`，断言预生成脚本调用参数、失败时的降级行为，以及 `manifest.json` 占位的写入与清理。
- `test/esm.test.ts`：mock `local-pkg` 的 `loadPackageJSONSync`，覆盖 ESM、CJS、缺 `package.json` 三种情况。
- `test/config.test.ts`：mock `unconfig`，断言 `autoGenerate` 废弃警告。
- `test/parser.test.ts` 覆盖平台别名、SSR 参数组装和日志脱敏。
- `test/env.test.ts` 使用临时目录验证环境变量合并、展开和类型声明，覆盖非法标识符键名。
- `test/devtools.test.ts` mock `@uni-helper/deploy`，覆盖自动打开开发者工具的开关、平台校验与配置合并；`test/findSoftware.test.ts` 覆盖 Windows 安装路径探测。
- `test/project.test.ts` 使用临时目录验证 uni-app x 项目目录（`path` / `relativePath`）解析。
- `test/cli-run.test.ts` 从 cac 入口验证参数透传、子进程失败处理、命令回显、平台清单、SDK 选择与钩子时机。外部子进程使用 mock。
- `test/hbuilder.test.ts` 覆盖 SDK 解析、两种 CLI 的路径探测与命令组装、退出码为 0 的错误、运行状态查询、产物检查与异常处理。
- `test/terminal.test.ts`：HBuilder CLI 的 dev 输出处理器，覆盖时间前缀去除、编译提示过滤、`ready in` 样式与跨 chunk 拼接。

## 代码架构

一次 `unh dev wx` / `unh build wx` 走完下面这些步骤：

1. `src/cli/run.ts` 读取配置并解析 `uniappx.path` / `uniappx.relativePath`，再通过 `assertEsmProject()` 检查 ESM 环境。
2. `loadCliConfig()` 读取 `unh.config.ts`，遇到 `autoGenerate` 时输出废弃警告。配置与项目目录只在本次命令中传递。
3. `src/cli/commands/compile.ts` 处理默认平台和别名。uni-app x 项目先解析 `uniappx.sdk`，校验目标平台、CLI 参数和对应 SDK 的 CLI 路径。
4. 开启 `env` 时，`loadEnv()` 按平台和模式读取 `.env*`，根据配置写入 `process.env` 和类型声明文件。
5. 命令回显对敏感值脱敏。普通 uni-app 项目通过 `preGenerateConfigFiles()` 触发 vite 插件写入真实配置。
6. 执行前置 hook、启动子进程，再按各自的就绪或完成条件执行后置 hook。

普通 uni-app 项目的 `composeUniArgs()` 返回参数数组，直接交给 `cross-spawn`。`getRawOptions()` 从原始 argv 中移除平台位置参数和选项值边界。`dev` 通过 `pipe` 接管 stdout，`formatUniDevOutput()` 处理终端输出。首次收到 `ready in` 时执行 `onDevAfter`；子进程在就绪前退出时命令失败。`build` 用 `sync` 等待命令结束，命令失败或非零退出时跳过 `onBuildAfter` 并返回非零状态。

uni-app x 项目由 `src/logics/hbuilder/` 按 `uniappx.sdk` 调用 HBuilder V 或 HBuilder X CLI，处理项目导入、运行状态和产物检查。判断成功时同时检查退出码和 CLI 输出，避免导入或发行失败时误触发后置钩子。HBuilder X 在导入项目前会先执行 `cli open`，Web 发行使用 `publish web`；HBuilder V 的 Web 发行使用 `publish h5`。

`unh deploy` 是另一条独立链路：平台和动作先在 `src/logics/deploy.ts` 里校验（`src/constants/deploy.ts` 存了一份可部署平台清单，避免为了校验去加载部署 SDK），通过后才 `await import('@uni-helper/deploy')` 调 SDK，结果由 `reportDeployResults` 汇总，有失败就把 `process.exitCode` 设成 1，不抛异常。

`src/logics/devtools.ts` 接收本次命令的平台、输出目录和 `mpDevTools` 配置，通过动态 import 的 `@uni-helper/deploy` 的 `open()` 打开开发者工具：先 `loadConfig` 读取 `deploy` 字段与环境变量，再把本次 dev 输出目录写进对应平台的 `projectPath`。`src/utils/findSoftware.ts` 仅用于在 Windows 上探测 HBuilder V / HBuilder X 的安装目录。

## 提交规范

提交信息遵循 [Conventional Commits](https://www.conventionalcommits.org/)，前缀用 `feat`、`fix`、`docs`、`style`、`refactor`、`perf`、`test`、`build`、`ci`、`chore`：

```text
feat(deploy): 支持钉钉小程序
fix(env): 修复 mode 为 local 时的报错信息
docs: 补充部署配置说明
```

仓库没有挂 git hook。提交前请在本地跑一遍和 CI 一致的检查：

```bash
pnpm build
pnpm lint
pnpm test
pnpm typecheck
```

## Pull Request 指南

- 一个 PR 处理一个问题，顺手改的内容单独开。
- 改了命令行为或配置项，同步更新 `README.md`；文档站正文在 [uni-helper/website](https://github.com/uni-helper/website) 仓库的 `content/unh/` 目录，需要另外提 PR。
- 等 CI 的 `test` job 通过。涉及预生成和部署的改动注意路径差异，test job 在 macOS 和 Windows 上也会跑。
- 方案不确定时先开 issue 讨论，别直接写完再提。

## 发布

发布由维护者完成：

```bash
pnpm release
```

`bumpp` 会升版本、提交、打 `v*` tag 并推送。tag 触发 `.github/workflows/release.yml`（`sxzz/workflows` 的 release 工作流，`publish: true`），发布前 `prepublishOnly` 会跑一次 `pnpm build`。

## 行为准则

参与本项目即表示你同意遵守 [uni-helper 组织行为准则](https://github.com/uni-helper/.github/blob/main/CODE_OF_CONDUCT.md)。

---

有疑问或想先讨论方案，请开 [GitHub Issue](https://github.com/uni-helper/unh/issues)。

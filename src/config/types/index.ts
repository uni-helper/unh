import type { Platform as DeployPlatform, DeployUserConfig } from '@uni-helper/deploy'
import type { BuildPhase } from '@/cli/types'
import type { Platform } from '@/constants'

export type PlatformAlias = Partial<Record<Platform, string[] | string>>

/**
 * manifest.json 生成配置
 * @deprecated 配置文件已改为在 dev/build 前由 vite-plugin-uni-manifest 自动生成，此类型不再生效
 */
export interface ManifestOptions {
  /**
   * minify the `manifest.json`
   * @default false
   */
  minify?: boolean
  /**
   * insert newline at the end of the `manifest.json`
   * @default false
   */
  insertFinalNewline?: boolean
}

export interface HookOptions {
  /**
   * 当前编译平台
   */
  platform?: Platform
  /**
   * 编译命令行参数
   */
  options?: Record<string, any>
  /**
   * 当前编译环境变量，需要开启`env`配置才有该数据
   */
  envData?: Record<string, string>
}

interface PlatformSpecificString {
  /** macOS 平台的值 */
  mac: string
  /** Windows 平台的值 */
  windows: string
}

/**
 * CLI 路径配置类型
 * 支持字符串或平台特定对象
 */
export type CliPathConfig = string | PlatformSpecificString

/**
 * uni-app x 使用的编辑器 SDK
 * - `'hbuilder-v'`：HBuilder V CLI
 * - `'hbuilder-x'`：HBuilder X CLI
 */
export type UniAppXSDK = 'hbuilder-v' | 'hbuilder-x'

/**
 * HBuilder 编辑器配置
 * 由 `uniappx.sdk` 决定使用 HBuilder V 还是 HBuilder X
 */
export interface HBuilderConfig {
  /**
   * HBuilder CLI 可执行文件路径
   * 支持字符串或按 macOS / Windows 分别配置。默认依次尝试环境变量（HBuilder V 为 HBUILDERV_HOME，HBuilder X 为 HX_HOME）、
   * Windows PATH 和默认安装位置；Linux 下 HBuilder X 需要显式配置。
   * 显式配置的文件不存在时直接报错。
   */
  cliPath?: CliPathConfig
}

/**
 * HBuilder X 配置
 */
export interface HBuilderXConfig extends HBuilderConfig {
  /**
   * 是否开启 HBuilder X 无头模式（需要 HBuilder X 5.36+，修改后需重启 HBuilder X 才会生效）
   *
   * - `true`：在 CLI 可执行文件同目录写入 `startup.ini`，在 `[General]` 段添加或更新 `HBUILDERX_CLI_HEADLESS=true`，
   *   不打开图形界面、仅保留 CLI 能力
   * - `false`：从同目录 `startup.ini` 的 `[General]` 段删除 `HBUILDERX_CLI_HEADLESS` 项，移除后文件没有其他内容时删除 `startup.ini`，
   *   用于关闭之前开启过的无头模式、恢复 UI 模式
   * - 不配置：不修改或删除已有的 `startup.ini`
   *
   * 无头模式与 UI 模式互斥：开启后双击 HBuilder X 不会启动图形界面，需要将 `headless` 设为 `false`
   * 或手动移除 `startup.ini` 后重启才能恢复 UI 模式。Linux 版 CLI 本身即无头运行，无需配置，此配置在 Linux 上不生效。
   */
  headless?: boolean
}

/**
 * uni-app x 项目配置
 * 在配置中设置 `uniappx`（对象或 `true`）即视为 uni-app x 项目
 */
export interface UniAppXConfig {
  /**
   * uni-app x 运行和发行使用的编辑器 SDK
   * @default 'hbuilder-v'
   */
  sdk?: UniAppXSDK
  /**
   * HBuilder V 配置，`sdk` 为 `'hbuilder-v'` 时生效
   */
  hbuilderV?: HBuilderConfig
  /**
   * HBuilder X 配置，`sdk` 为 `'hbuilder-x'` 时生效
   */
  hbuilderX?: HBuilderXConfig
  /**
   * uni-app x 项目目录的完整路径（绝对路径，目录内包含 manifest.json）
   * 同时配置时优先于 `relativePath`，默认使用当前工作目录
   */
  path?: string
  /**
   * uni-app x 项目目录相对当前工作目录的路径，例如项目在 `src` 下时传 `'src'`
   * 未配置 `path` 时生效，默认使用当前工作目录
   */
  relativePath?: string
}

/**
 * uni 助手配置
 */
export interface UniHelperConfig {
  /**
   * 平台别名配置
   * 用于自定义配置不同平台的别名，
   */
  platform?: {
    /**
     * 默认平台
     * 用于指定默认的平台，当未指定平台时使用该平台
     * @default 'h5'
     */
    default?: Platform
    /**
     * 平台别名
     * 用于自定义配置不同平台的别名，
     */
    alias?: PlatformAlias
  }
  hooks?: {
    /** 安装依赖时执行 */
    prepare?: () => void | Promise<void>
    /** 开发前执行 */
    dev?: (options: HookOptions) => void | Promise<void>
    /** 开发后执行, 只会执行一次 */
    onDevAfter?: (options: HookOptions) => void | Promise<void>
    /** 构建前执行 */
    build?: (options: HookOptions) => void | Promise<void>
    /** 构建后执行 */
    onBuildAfter?: (options: HookOptions) => void | Promise<void>
  }
  /**
   * 自动生成配置文件
   * @deprecated 已废弃，无需配置。pages.json、manifest.json 等配置文件
   * 会在 dev/build 前由对应插件（vite-plugin-uni-pages、vite-plugin-uni-manifest）
   * 自动生成，unh 会预先触发插件完成生成，保证配置内容真实有效
   */
  autoGenerate?: {
    /**
     * 自动生成的文件输出目录
     * @deprecated 已废弃，无需配置
     * @default 'src'
     */
    outDir?: string
    /**
     * 是否自动生成pages.json
     * @deprecated 已废弃，无需配置，pages.json 会自动生成
     * @default false
     */
    pages?: boolean | BuildPhase[]
    /**
     * 是否自动生成manifest.json
     * @deprecated 已废弃，无需配置，manifest.json 会自动生成
     * @default false
     */
    manifest?: boolean | ManifestOptions & {
      commands?: BuildPhase[]
    }
  }
  /**
   * 加载环境变量配置
   * [旨在根据当前编译平台及模式提前加载对应的环境变量并生成类型声明文件]
   * 默认不开启
   */
  env?: true | {
    /**
     * 环境变量文件根目录，默认项目根目录
     */
    root?: string
    /**
     * 是否使用平台名称当作子目录，默认为 `false`
     * 假设`root`为`envs`，开启该参数后，则环境变量文件路径：`envs/mp-weixin/.env` 、`envs/h5/.env`...
     */
    usePlatformDir?: boolean
    /**
     * 筛选需加载的环境变量名前缀，默认为 `['VITE_', 'UNI_']`
     */
    prefixes?: string[]
    /**
     * 是否将加载的环境变量合并至`process.env`中，默认为 `true`
     */
    intoProcess?: boolean
    /**
     * 是否生成类型声明文件，默认为 `uni-env.d.ts`
     */
    dts?: false | string
  }
  /**
   * 小程序开发者工具配置
   * 仅普通 uni-app 项目生效，uni-app x 的开发者工具由所选的 HBuilder SDK 启动
   */
  mpDevTools?: {
    /**
     * 是否在 `unh dev` 就绪后自动打开小程序开发者工具
     * 复用 `@uni-helper/deploy` 的 `open` 能力，产物目录自动使用本次 dev 的输出目录；
     * 无需配置上传私钥或平台凭据
     * @default false
     */
    open?: boolean
    /**
     * 按平台指定小程序开发者工具路径，键为平台名，只读取当前 `dev` 平台对应的值
     * 值可写字符串，或按系统写 `{ mac, windows }`（macOS 取 `mac`，Windows 取 `windows`）
     * 微信、百度填工具安装目录（macOS 填 `.app` 目录，Windows 填含 `cli.bat` 的安装目录）；
     * 支付宝、钉钉填传给 `minidev` 的应用路径（`appPath`）；
     * 对 `mp-weixin`、`mp-alipay`、`mp-dingtalk`、`mp-baidu` 生效，`mp-toutiao` 由 `tt-ide-cli` 自行查找
     *
     * @example
     * ```ts
     * export default defineConfig({
     *   mpDevTools: {
     *     open: true,
     *     path: {
     *       'mp-weixin': {
     *         mac: '/Applications/wechatwebdevtools.app',
     *         windows: 'D:\\wechatwebdevtools',
     *       },
     *       'mp-alipay': '/Applications/alipay-ide.app',
     *     },
     *   },
     * })
     * ```
     *
     * @default 不设置、当前平台未配置或当前系统未提供对应值时，回退到 `deploy.<平台>.devToolsInstallPath`，再未配置则由平台工具默认探测
     */
    path?: Partial<Record<DeployPlatform, string | PlatformSpecificString>>
  }
  /**
   * uni-app x 配置
   * 配置为对象或 `true` 时按 uni-app x 项目处理，未配置或设为 `false` 时为普通 uni-app 项目
   */
  uniappx?: boolean | UniAppXConfig
  /**
   * 小程序部署配置，供 `unh deploy` 使用；启用 `mpDevTools.open` 时其中的 `devToolsInstallPath` 也可作为工具路径兜底（推荐用 `mpDevTools.path`）。
   *
   * @example
   * ```ts
   * export default defineConfig({
   *   deploy: {
   *     'mp-weixin': { appid: 'wx1234567890' },
   *   },
   * })
   * ```
   */
  deploy?: DeployUserConfig
}

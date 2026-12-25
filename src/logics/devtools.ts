import type { Platform as DeployPlatform } from '@uni-helper/deploy'
import type { UniHelperConfig } from '@/config'
import type { Platform } from '@/constants'
import process from 'node:process'
import { bold } from 'kolorist'
import { PLATFORM_DESCRIPTIONS } from '@/constants'
import { logger } from '@/utils/log'

/**
 * 通过 `@uni-helper/deploy` 的 open 能力打开小程序开发者工具。
 *
 * 产物目录固定为本次 dev 的输出目录，不要求配置上传私钥或平台凭据；
 * 工具路径按当前平台取 `mpDevTools.path[platform]`（对象形式按当前系统取 `mac` 或 `windows`），
 * 未配置时回退到 `deploy.<平台>.devToolsInstallPath`。
 */

function pickDevToolsInstallPath(
  value: string | { mac: string, windows: string } | undefined,
): string | undefined {
  if (typeof value === 'string' || !value)
    return value

  if (process.platform === 'darwin')
    return value.mac
  if (process.platform === 'win32')
    return value.windows
  return undefined
}
export async function openMPDevtools(
  platform: Platform,
  outputDir: string,
  config: Pick<UniHelperConfig, 'mpDevTools' | 'deploy'>,
): Promise<void> {
  if (!config.mpDevTools?.open || !platform.startsWith('mp'))
    return

  try {
    // 部署 SDK 及二维码相关依赖较重，仅在真正需要打开开发者工具时加载
    const { loadConfig, normalizePlatform, open, PLATFORMS } = await import('@uni-helper/deploy')
    const deployPlatform = normalizePlatform(platform)
    const supportsOpen = (name: DeployPlatform | undefined): name is Exclude<DeployPlatform, 'mp-jd'> =>
      name != null && name !== 'mp-jd'
    if (!supportsOpen(deployPlatform)) {
      const name = PLATFORM_DESCRIPTIONS[platform]?.replace(/小程序$/, '') ?? platform
      logger.warn(`暂不支持自动打开${bold(`${name}开发者工具`)}`)
      logger.info(`支持的平台: ${PLATFORMS.filter(supportsOpen).join('、')}`)
      return
    }

    const cwd = process.cwd()
    const resolved = await loadConfig(config.deploy ?? {}, cwd, { configFile: false })
    const devToolsInstallPath = pickDevToolsInstallPath(config.mpDevTools.path?.[deployPlatform])
    // 平台配置可能为空，用 Object.assign 写入以保证本次 dev 输出目录始终生效
    Object.assign(resolved, {
      [deployPlatform]: {
        ...resolved[deployPlatform],
        ...(devToolsInstallPath ? { devToolsInstallPath } : {}),
        projectPath: outputDir,
      },
    })

    const results = await open({ platform: deployPlatform, cwd, config: resolved, configFile: false })
    // open 内部捕获异常并返回 DeployResult[]，不会 reject；具体原因已由 SDK 打印
    if (!results.length || results.some(result => !result.success)) {
      logger.warn(`自动打开${bold(PLATFORM_DESCRIPTIONS[platform] ?? platform)}失败`)
    }
  }
  catch (error) {
    logger.error(`打开小程序开发者工具失败: ${error instanceof Error ? error.message : error}`)
  }
}

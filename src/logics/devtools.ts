import type { DeployUserConfig } from '@uni-helper/deploy'
import type { UniHelperConfig } from '@/config'
import type { Platform } from '@/constants'
import process from 'node:process'
import { bold } from 'kolorist'
import { PLATFORM_DESCRIPTIONS } from '@/constants'
import { logger } from '@/utils/log'

/**
 * 通过 `@uni-helper/deploy` 的 open 能力打开小程序开发者工具。
 *
 * 产物目录固定为本次 dev 的输出目录，平台凭据、`devToolsInstallPath` 等其余配置
 * 沿用 `deploy` 字段与环境变量。
 */
export async function openMPDevtools(platform: Platform, outputDir: string, config: UniHelperConfig['mpDevTools']): Promise<void> {
  if (!config?.open || !platform.startsWith('mp'))
    return

  try {
    // 部署 SDK 及二维码相关依赖较重，仅在真正需要打开开发者工具时加载
    const { loadConfig, normalizePlatform, open, PLATFORMS } = await import('@uni-helper/deploy')
    const deployPlatform = normalizePlatform(platform)
    if (!deployPlatform) {
      const name = PLATFORM_DESCRIPTIONS[platform]?.replace(/小程序$/, '') ?? platform
      logger.warn(`暂不支持自动打开${bold(`${name}开发者工具`)}`)
      logger.info(`支持的平台: ${PLATFORMS.join('、')}`)
      return
    }

    const cwd = process.cwd()
    const resolved = await loadConfig({}, cwd)
    const platformConfig = resolved[deployPlatform]
    const deployConfig: DeployUserConfig = platformConfig
      ? {
          ...resolved,
          [deployPlatform]: {
            ...platformConfig,
            projectPath: outputDir,
          },
        }
      : resolved
    await open({ platform: deployPlatform, cwd, config: deployConfig, configFile: false })
  }
  catch (error) {
    logger.error(`打开小程序开发者工具失败: ${error instanceof Error ? error.message : error}`)
  }
}

import type { DeployUserConfig } from '@uni-helper/deploy'
import type { CliContext } from '../types'
import process from 'node:process'
import {
  inspectProject,
  reportDeployResults,
  resolveDeployAction,
  resolveDeployConfigFile,
  resolveDeployPlatforms,
  splitDeployTargets,
} from '@/logics'
import { logger } from '@/utils/log'

/**
 * 部署命令的选项
 */
export interface DeployCommandOptions {
  platform?: string | string[]
  action?: string
  cwd?: string
  config?: string | false
  appVersion?: string
  desc?: string
  projectPath?: string
}

/**
 * 处理 deploy 命令。
 *
 * 借助 `@uni-helper/deploy` 的 SDK 能力完成上传体验版、生成预览二维码、
 * 打开开发者工具等动作。平台与动作在本层先行校验并给出中文提示；
 * 其余配置完全交给 SDK 读取 `unh.config.ts` 的 `deploy` 字段，
 * 因此配置项、环境变量与优先级都与 `uni-deploy` 保持一致。
 */
export async function handleDeployCommand(
  targets: string[] | undefined,
  options: DeployCommandOptions,
  { config, project }: CliContext,
): Promise<void> {
  const cwd = options.cwd || process.cwd()

  try {
    const parsed = splitDeployTargets(targets ?? [])

    // 显式传入的 -a/--action 优先于位置参数中的动作
    const action = resolveDeployAction(options.action ?? parsed.action)
    // -p/--platform 与位置参数中的平台取并集，位置参数在前以保持书写顺序
    const platform = resolveDeployPlatforms(parsed.platforms.concat(options.platform ?? []), config)

    // 仅显式传入时才覆盖，避免以 undefined 干扰 SDK 的配置优先级
    const inlineConfig = {
      ...(options.appVersion ? { version: options.appVersion } : {}),
      ...(options.desc ? { desc: options.desc } : {}),
      ...(options.projectPath ? { projectPath: options.projectPath } : {}),
    }

    // 部署 SDK 及其二维码相关依赖较重，仅在真正执行部署时加载
    const { deploy, loadConfig } = await import('@uni-helper/deploy')
    let configFile = resolveDeployConfigFile(options.config)
    let deployConfig: DeployUserConfig = inlineConfig
    const deployProject = options.cwd ? inspectProject(cwd) : project
    if ((!platform || platform.includes('mp-weixin')) && deployProject.type !== 'uni-app') {
      // 按 SDK 的规则合并自定义配置和环境变量，避免覆盖微信凭据或给其他平台注入微信产物。
      const resolved = await loadConfig(inlineConfig, cwd, { configFile })
      const weixin = resolved['mp-weixin']
      if (weixin) {
        weixin.projectPath = options.projectPath || weixin.projectPath || resolved.projectPath || 'unpackage/dist/build/mp-weixin'
      }
      deployConfig = resolved
      configFile = false
    }

    const results = await deploy({
      action,
      platform,
      cwd,
      config: deployConfig,
      configFile,
    })

    if (!reportDeployResults(results)) {
      process.exitCode = 1
    }
  }
  catch (error) {
    logger.error(error instanceof Error ? error.message : error)
    process.exitCode = 1
  }
}

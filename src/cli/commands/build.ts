import type { UniHelperConfig } from '@/config/types'
import type { Platform } from '@/constants'
import type { HBuilderPlatform } from '@/logics'
import nodePath from 'node:path'
import process from 'node:process'
import {
  composeHBuilderArgs,
  composeUniCommand,
  executeAfterHooks,
  executeBeforeHooks,
  executeUniCommandOnBuild,
  formatHBuilderCommand,
  getHBuilderFailureMessage,
  isUniAppXProject,
  loadEnv,
  preGenerateConfigFiles,
  resolveHBuilderCliPath,
  resolveHBuilderPlatform,
  resolveTargetPlatform,
  runHBuilderBuild,
} from '@/logics'
import { logger } from '@/utils/log'
import { getCliConfig, setGlobalConfig } from '../config'

/**
 * 处理构建/开发命令
 */
export async function handleBuildCommand(
  argument: string | undefined,
  options: Record<string, any>,
  rawArgs: string[],
): Promise<void> {
  const config = getCliConfig()
  const platform = resolveTargetPlatform(argument, config)

  if (isUniAppXProject()) {
    await handleUniAppXBuildCommand(config, platform, options, rawArgs)
    return
  }

  setGlobalConfig({ type: 'build', platform })

  const mode = options.m || options.mode || 'production'
  const envData = config.env ? await loadEnv(platform, mode, config.env) : undefined

  const uniCommand = composeUniCommand('build', platform, rawArgs)
  console.log(`> ${uniCommand} \n`)

  // 预生成配置文件（pages.json、manifest.json 等），避免 uni 基于占位内容误判编译开关
  preGenerateConfigFiles(platform)

  // 执行自定义前置钩子
  await executeBeforeHooks('build', config, options, platform, envData)

  // 执行uni命令
  executeUniCommandOnBuild(uniCommand)

  // 执行自定义后置钩子
  await executeAfterHooks('build', config, options, platform, envData)
}

/**
 * 处理 uni-app x 项目的构建命令，通过 HBuilder V CLI 发行
 */
async function handleUniAppXBuildCommand(
  config: UniHelperConfig,
  inputPlatform: Platform,
  options: Record<string, any>,
  rawArgs: string[],
): Promise<void> {
  let platform: HBuilderPlatform
  let cliPath: string
  try {
    platform = resolveHBuilderPlatform('build', inputPlatform)
    cliPath = resolveHBuilderCliPath(config.hbuilder)
  }
  catch (error) {
    logger.error((error as Error).message)
    process.exitCode = 1
    return
  }

  setGlobalConfig({ type: 'build', platform })

  const mode = options.m || options.mode || 'production'
  const envData = config.env ? await loadEnv(platform, mode, config.env) : undefined

  const projectPath = nodePath.resolve(process.cwd())
  const args = composeHBuilderArgs('build', platform, rawArgs, projectPath)
  console.log(`> ${formatHBuilderCommand(cliPath, args)} \n`)

  // uni-app x 的 pages.json、manifest.json 由 HBuilder 管理，不需要预生成
  await executeBeforeHooks('build', config, options, platform, envData)

  const result = await runHBuilderBuild(cliPath, projectPath, args)
  if (!result.ok) {
    logger.error(getHBuilderFailureMessage(result))
    process.exitCode = 1
    return
  }

  await executeAfterHooks('build', config, options, platform, envData)
}

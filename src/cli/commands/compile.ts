import type { BuildPhase, CliContext } from '../types'
import type { UniAppXSDK } from '@/config/types'
import type { Platform } from '@/constants'
import process from 'node:process'
import {
  assertEsmProject,
  composeHBuilderArgs,
  composeUniArgs,
  ensureHBuilderHeadless,
  executeUniCommandOnBuild,
  executeUniCommandOnDev,
  formatCommand,
  getHBuilderFailureMessage,
  loadEnv,
  preGenerateConfigFiles,
  resolveHBuilderCliPath,
  resolveHBuilderPlatform,
  resolvePlatformAlias,
  resolveUniAppXSDK,
  runHBuilderBuild,
  runHBuilderDev,
} from '@/logics'
import { openMPDevtools } from '@/logics/devtools'
import { logger } from '@/utils/log'

function resolveMode(command: BuildPhase, options: Record<string, any>): string {
  const raw = options.mode ?? options.m
  if (raw === undefined)
    return command === 'dev' ? 'development' : 'production'
  const value = Array.isArray(raw) ? raw.at(-1) : raw
  if (typeof value !== 'string' || !value)
    throw new Error('--mode / -m 缺少模式名')
  return value
}

export async function handleCompileCommand(
  command: BuildPhase,
  { config, uniAppX, projectPath }: CliContext,
  input: string | undefined,
  options: Record<string, any>,
  rawArgs: string[],
): Promise<void> {
  assertEsmProject()

  const target = input || config.platform?.default || 'h5'
  let platform = resolvePlatformAlias(target, config.platform?.alias) as Platform
  let hbuilder: { sdk: UniAppXSDK, cliPath: string, projectPath: string, args: string[] } | undefined

  // SDK、参数、路径校验或无头模式配置写入失败时，不能加载环境变量或执行用户钩子。
  if (uniAppX) {
    try {
      const sdk = resolveUniAppXSDK(config.uniappx)
      platform = resolveHBuilderPlatform(command, platform)
      const args = composeHBuilderArgs(command, platform, rawArgs, projectPath, sdk)
      const uniappx = config.uniappx && typeof config.uniappx === 'object' ? config.uniappx : undefined
      const hbuilderConfig = sdk === 'hbuilder-x' ? uniappx?.hbuilderX : uniappx?.hbuilderV
      const cliPath = resolveHBuilderCliPath(hbuilderConfig, sdk)
      if (sdk === 'hbuilder-x')
        ensureHBuilderHeadless(cliPath, uniappx?.hbuilderX)
      hbuilder = { sdk, cliPath, projectPath, args }
    }
    catch (error) {
      logger.error(error instanceof Error ? error.message : error)
      process.exitCode = 1
      return
    }
  }

  const mode = resolveMode(command, options)
  const envData = config.env ? loadEnv(platform, mode, config.env) : undefined
  const args = hbuilder?.args ?? composeUniArgs(command, platform, rawArgs)
  console.log(`> ${formatCommand(hbuilder?.cliPath ?? 'uni', args)} \n`)
  preGenerateConfigFiles(platform, command, mode)

  await config.hooks?.[command]?.({ platform, options, envData })
  const afterKey = command === 'dev' ? 'onDevAfter' : 'onBuildAfter'
  const after = () => config.hooks?.[afterKey]?.({ platform, options, envData })

  if (hbuilder) {
    const { sdk, cliPath, projectPath } = hbuilder
    // 常驻的 HBuilder CLI 在确认就绪时就要执行后置钩子，不能等到退出。
    const result = command === 'dev'
      ? await runHBuilderDev(cliPath, projectPath, args, after, sdk)
      : await runHBuilderBuild(cliPath, projectPath, args, sdk)
    if (!result.ok) {
      logger.error(getHBuilderFailureMessage(result, sdk))
      process.exitCode = 1
      return
    }
    if (command === 'dev')
      return
  }
  else if (command === 'dev') {
    await executeUniCommandOnDev(args, dir => void openMPDevtools(platform, dir, config), after)
    return
  }
  else {
    executeUniCommandOnBuild(args)
  }
  await after()
}

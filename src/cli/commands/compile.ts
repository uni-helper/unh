import type { BuildPhase, CliContext } from '../types'
import type { Platform } from '@/constants'
import process from 'node:process'
import {
  composeHBuilderArgs,
  composeUniArgs,
  executeUniCommandOnBuild,
  executeUniCommandOnDev,
  formatCommand,
  getHBuilderFailureMessage,
  getProjectType,
  loadEnv,
  preGenerateConfigFiles,
  resolveHBuilderCliPath,
  resolveHBuilderPlatform,
  resolvePlatformAlias,
  runHBuilderBuild,
  runHBuilderDev,
  VDOM_HINT,
} from '@/logics'
import { openMPDevtools } from '@/logics/devtools'
import { logger } from '@/utils/log'

export async function handleCompileCommand(
  command: BuildPhase,
  { config, project }: CliContext,
  input: string | undefined,
  options: Record<string, any>,
  rawArgs: string[],
): Promise<void> {
  const target = input || config.platform?.default || 'h5'
  let platform = resolvePlatformAlias(target, config.platform?.alias) as Platform
  let hbuilder: { cliPath: string, projectPath: string, args: string[] } | undefined

  // HBuilder V 参数和路径校验失败时，不能加载环境变量或执行用户钩子。
  if (project.type !== 'uni-app') {
    try {
      if (getProjectType(project, platform) === 'vdom')
        throw new Error(VDOM_HINT)
      platform = resolveHBuilderPlatform(command, platform)
      const projectPath = process.cwd()
      const args = composeHBuilderArgs(command, platform, rawArgs, projectPath)
      hbuilder = { cliPath: resolveHBuilderCliPath(config.uniappx?.hbuilderV), projectPath, args }
    }
    catch (error) {
      logger.error(error instanceof Error ? error.message : error)
      process.exitCode = 1
      return
    }
  }

  const mode = options.m || options.mode || (command === 'dev' ? 'development' : 'production')
  const envData = config.env ? loadEnv(platform, mode, config.env) : undefined
  const args = hbuilder?.args ?? composeUniArgs(command, platform, rawArgs)
  console.log(`> ${formatCommand(hbuilder?.cliPath ?? 'uni', args)} \n`)
  if (!hbuilder)
    preGenerateConfigFiles(platform)

  await config.hooks?.[command]?.({ platform, options, envData })
  const afterKey = command === 'dev' ? 'onDevAfter' : 'onBuildAfter'
  const after = () => config.hooks?.[afterKey]?.({ platform, options, envData })

  if (hbuilder) {
    const { cliPath, projectPath } = hbuilder
    // 常驻的 HBuilder V 在确认就绪时就要执行后置钩子，不能等到退出。
    const result = command === 'dev'
      ? await runHBuilderDev(cliPath, projectPath, args, after)
      : await runHBuilderBuild(cliPath, projectPath, args)
    if (!result.ok) {
      logger.error(getHBuilderFailureMessage(result))
      process.exitCode = 1
      return
    }
    if (command === 'dev')
      return
  }
  else if (command === 'dev') {
    await executeUniCommandOnDev(args, dir => void openMPDevtools(platform, dir, config.mpDevTools))
  }
  else {
    executeUniCommandOnBuild(args)
  }
  await after()
}

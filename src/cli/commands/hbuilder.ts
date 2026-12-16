import type { UniHelperConfig } from '@/config/types'
import type { HBuilderCommand, HBuilderPlatform } from '@/logics'
import process from 'node:process'
import {
  composeHBuilderArgs,
  executeAfterHooks,
  executeBeforeHooks,
  formatHBuilderCommand,
  getHBuilderFailureMessage,
  loadEnv,
  resolveHBuilderCliPath,
  resolveHBuilderPlatform,
  runHBuilderBuild,
  runHBuilderDev,
  VDOM_HINT,
} from '@/logics'
import { logger } from '@/utils/log'
import { setGlobalConfig } from '../config'

/** uni-app x 共用参数校验与环境准备，dev 的后置钩子在就绪时执行。 */
export async function handleHBuilderCommand(
  command: HBuilderCommand,
  project: 'vapor' | 'vdom',
  config: UniHelperConfig,
  inputPlatform: string,
  options: Record<string, any>,
  rawArgs: string[],
): Promise<void> {
  const projectPath = process.cwd()
  let platform: HBuilderPlatform
  let cliPath: string
  let args: string[]
  try {
    if (project === 'vdom') {
      throw new Error(VDOM_HINT)
    }
    platform = resolveHBuilderPlatform(command, inputPlatform)
    args = composeHBuilderArgs(command, platform, rawArgs, projectPath)
    cliPath = resolveHBuilderCliPath(config.hbuilder)
  }
  catch (error) {
    logger.error((error as Error).message)
    process.exitCode = 1
    return
  }

  setGlobalConfig({ type: command, platform })
  const mode = options.m || options.mode || (command === 'dev' ? 'development' : 'production')
  const envData = config.env ? await loadEnv(platform, mode, config.env) : undefined
  console.log(`> ${formatHBuilderCommand(cliPath, args)} \n`)
  await executeBeforeHooks(command, config, options, platform, envData)

  const after = () => executeAfterHooks(command, config, options, platform, envData)
  const result = command === 'dev'
    ? await runHBuilderDev(cliPath, projectPath, args, after)
    : await runHBuilderBuild(cliPath, projectPath, args)
  if (!result.ok) {
    logger.error(getHBuilderFailureMessage(result))
    process.exitCode = 1
    return
  }
  if (command === 'build') {
    await after()
  }
}

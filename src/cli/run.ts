import process from 'node:process'
import { cac } from 'cac'
import { DEPLOY_ACTION_HINTS, DEPLOY_PLATFORMS } from '@/constants'
import { getRawOptions, resolveUniAppXProjectPath, runPkg } from '@/logics'
import { logger } from '@/utils/log'
import { version } from '../../package.json'
import { customHelp, handleCompileCommand, handleDeployCommand, handlePlatformCommand } from './commands'
import { loadCliConfig } from './config'

export async function runCli(argv: string[]): Promise<void> {
  const config = await loadCliConfig()
  const uniAppX = Boolean(config.uniappx)
  let projectPath: string
  try {
    projectPath = resolveUniAppXProjectPath(config.uniappx)
  }
  catch (error) {
    logger.error(error instanceof Error ? error.message : error)
    process.exitCode = 1
    return
  }

  const context = { config, uniAppX, projectPath }
  const cli = cac('unh')

  // cac 把全局 --version 当布尔选项，微信发行的版本号会被误当成位置参数。
  if (!uniAppX || !['dev', 'build'].includes(argv[2])) {
    cli.version(version)
  }

  cli.command('prepare', '准备项目环境').action(() => config.hooks?.prepare?.())

  for (const [name, description] of [
    ['dev', '启动开发服务器'],
    ['build', '构建项目'],
  ] as const) {
    cli.command(`${name} [platform]`, description)
      .allowUnknownOptions()
      .action((platform, options) => {
        if (uniAppX && platform && argv[3] !== platform) {
          throw new Error('请将平台名紧跟在 dev 或 build 后面，例如 unh dev h5 --mode uat')
        }
        return handleCompileCommand(name, context, platform, options, getRawOptions(argv, platform, options))
      })
  }

  cli.command('info', '显示项目信息').action(() => runPkg('@create-uni/info'))

  cli.command('deploy [...targets]', '部署小程序构建产物')
    .option('-p, --platform <platform>', `目标平台，多个平台用逗号分隔。可选：${DEPLOY_PLATFORMS.join('/')}`)
    .option('-a, --action <action>', `部署动作。可选：${DEPLOY_ACTION_HINTS.join('/')}`)
    .option('--cwd <dir>', '工作目录，默认为当前目录')
    .option('--config <path>', '自定义配置文件路径，传 false 表示不读取配置文件')
    .option('--app-version <version>', '版本号，覆盖配置文件中的 version')
    .option('--desc <desc>', '版本描述，覆盖配置文件中的 desc')
    .option('--project-path <path>', '构建产物目录，覆盖配置文件中的 projectPath')
    .action((targets, options) => handleDeployCommand(targets, options, context))

  cli.command('platform', '显示可编译平台').action(() => handlePlatformCommand(uniAppX))
  cli.help(customHelp)

  // cac 默认不会等待异步 action，显式等待才能把 hook 异常交给入口处理。
  cli.parse(argv, { run: false })
  if (!cli.matchedCommand) {
    if (cli.options.help || cli.options.version)
      return
    if (cli.args.length > 0) {
      logger.error(`未知命令: ${cli.args[0]}，运行 unh --help 查看可用命令`)
      process.exitCode = 1
      return
    }
    cli.outputHelp()
    return
  }
  await cli.runMatchedCommand()
}

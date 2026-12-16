import { cac } from 'cac'
import { assertEsmProject, getRawOptions, isUniAppXProject } from '@/logics'
import { version } from '../../package.json'
import {
  customHelp,
  handleBuildCommand,
  handleDeployCommand,
  handleDevCommand,
  handleInfoCommand,
  handlePlatformCommand,
  handlePrepareCommand,
} from './commands'
import { getCliConfig, loadCliConfig } from './config'

export async function runCli(argv: string[]): Promise<void> {
  const uniAppX = isUniAppXProject()
  if (!uniAppX) {
    assertEsmProject()
  }
  await loadCliConfig()
  const defaultPlatform = getCliConfig()?.platform?.default || 'h5'
  const cli = cac('unh')

  // cac 把全局 --version 当布尔选项，微信发行的版本号会被误当成位置参数。
  if (!uniAppX || !['dev', 'build'].includes(argv[2])) {
    cli.version(version)
  }

  // prepare 命令
  cli
    .command('prepare', '准备项目环境')
    .action(async () => {
      await handlePrepareCommand()
    })

  for (const [name, description, handler] of [
    ['dev', '启动开发服务器', handleDevCommand],
    ['build', '构建项目', handleBuildCommand],
  ] as const) {
    cli.command(`${name} [platform]`, description)
      .allowUnknownOptions()
      .action(async (platform, options) => {
        if (uniAppX && platform && argv[3] !== platform) {
          throw new Error('请将平台名紧跟在 dev 或 build 后面，例如 unh dev h5 --mode uat')
        }
        const target = platform || defaultPlatform
        await handler(target, options, getRawOptions(cli, target))
      })
  }

  // 信息
  cli
    .command('info', '显示项目信息')
    .action(async () => {
      await handleInfoCommand()
    })

  // deploy 命令
  cli
    .command('deploy [...targets]', '部署小程序构建产物')
    .option('-p, --platform <platform>', '目标平台，多个平台用逗号分隔。可选：mp-weixin/mp-alipay/mp-toutiao/mp-baidu/mp-jd/mp-dingtalk')
    .option('-a, --action <action>', '部署动作。可选：upload（上传体验版）/preview（生成预览二维码）/open（打开开发者工具）')
    .option('--cwd <dir>', '工作目录，默认为当前目录')
    .option('--config <path>', '自定义配置文件路径，传 false 表示不读取配置文件')
    .option('--app-version <version>', '版本号，覆盖配置文件中的 version')
    .option('--desc <desc>', '版本描述，覆盖配置文件中的 desc')
    .option('--project-path <path>', '构建产物目录，覆盖配置文件中的 projectPath')
    .action(async (targets, options) => {
      await handleDeployCommand(targets, options)
    })

  // platform 命令
  cli
    .command('platform', '显示可编译平台')
    .action(async () => {
      handlePlatformCommand()
    })

  // 全局帮助选项 - 使用独立的中文帮助模块
  cli.help(customHelp)

  // cac 默认不会等待异步 action，显式等待才能把 hook 异常交给入口处理。
  cli.parse(argv, { run: false })
  await cli.runMatchedCommand()
}

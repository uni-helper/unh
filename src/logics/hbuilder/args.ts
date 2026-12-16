import type { HBuilderCommand, HBuilderPlatform } from './platform'
import { resolveDefaultHBuilderBrowser } from './browser'

function getExtraArgs(args: string[]): string[] {
  const result: string[] = []
  for (let i = 0; i < args.length; i++) {
    const arg = args[i]
    const [name] = arg.split('=', 1)
    if (['--project', '--platform', '--type', '--ssr'].includes(name.toLowerCase())) {
      const hint = name.toLowerCase() === '--ssr' ? 'SSR 构建请使用 unh build h5:ssr。' : ''
      throw new Error(`${name} 由 unh 根据当前项目和平台生成，请移除此参数。${hint}`)
    }
    if (name === '-m' || name === '--mode') {
      const mode = arg === name ? args[++i] : arg.slice(name.length + 1)
      if (!mode || mode.startsWith('-')) {
        throw new Error(`${name} 缺少模式名`)
      }
      continue
    }
    result.push(arg)
  }
  return result
}

function hasBrowserArg(args: string[]): boolean {
  return args.some(arg => arg === '--browser' || arg.startsWith('--browser='))
}

/**
 * 组装 HBuilder V CLI 的 argv（不含可执行文件），直接以数组形式交给子进程
 */
export function composeHBuilderArgs(
  command: HBuilderCommand,
  platform: HBuilderPlatform,
  rawArgs: string[],
  projectPath: string,
): string[] {
  const extraArgs = getExtraArgs(rawArgs)

  if (command === 'dev') {
    const hbuilderPlatform = platform === 'h5' ? 'web' : platform
    if (hbuilderPlatform === 'web' && getOption(extraArgs, 'compile') === 'true') {
      throw new Error('HBuilder V 的 Web 端不支持 --compile true')
    }
    const browserArgs: string[] = []
    if (hbuilderPlatform === 'web' && !hasBrowserArg(extraArgs)) {
      const browser = resolveDefaultHBuilderBrowser()
      if (browser) {
        browserArgs.push('--browser', browser)
      }
    }
    return ['launch', hbuilderPlatform, '--project', projectPath, ...browserArgs, ...extraArgs]
  }

  if (platform === 'h5:ssr') {
    return ['publish', 'h5', '--project', projectPath, '--ssr', 'true', ...extraArgs]
  }
  if (platform.startsWith('app-')) {
    return ['publish', platform, '--type', 'appResource', '--project', projectPath, ...extraArgs]
  }
  return ['publish', platform, '--project', projectPath, ...extraArgs]
}

/**
 * 生成用于日志回显的命令字符串，含空格的参数加引号；执行时不使用这个字符串
 */
export function formatHBuilderCommand(cliPath: string, args: string[]): string {
  const display = [cliPath]
  for (let i = 0; i < args.length; i++) {
    const arg = args[i]
    const [name] = arg.split('=', 1)
    if (/^--(?:private[-_]?key|token|secret|[\w.-]*password)$/i.test(name)) {
      if (arg === name) {
        display.push(name, '***')
        i++
      }
      else {
        display.push(`${name}=***`)
      }
    }
    else {
      display.push(arg)
    }
  }
  return display
    .map(arg => (/\s/.test(arg) ? `"${arg}"` : arg))
    .join(' ')
}

export function getOption(args: string[], name: string): string | undefined {
  const flag = `--${name}`
  const index = args.findLastIndex(arg => arg === flag || arg.startsWith(`${flag}=`))
  if (index < 0)
    return
  return args[index] === flag ? args[index + 1] : args[index].slice(flag.length + 1)
}

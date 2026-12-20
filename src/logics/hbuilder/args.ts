import type { HBuilderPlatform } from './platform'
import type { BuildPhase } from '@/cli/types'
import type { UniAppXSDK } from '@/config/types'
import { resolveDefaultHBuilderBrowser } from './browser'
import { DEFAULT_UNI_APP_X_SDK, getHBuilderLabel } from './sdk'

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
 * 组装 HBuilder CLI 的 argv（不含可执行文件），直接以数组形式交给子进程
 * HBuilder X 的 Web 发行平台名为 web，HBuilder V 为 h5
 */
export function composeHBuilderArgs(
  command: BuildPhase,
  platform: HBuilderPlatform,
  rawArgs: string[],
  projectPath: string,
  sdk: UniAppXSDK = DEFAULT_UNI_APP_X_SDK,
): string[] {
  const extraArgs = getExtraArgs(rawArgs)
  const publishPlatform = sdk === 'hbuilder-x'
    ? (platform === 'h5' || platform === 'h5:ssr' ? 'web' : platform)
    : (platform === 'h5:ssr' ? 'h5' : platform)

  if (command === 'dev') {
    const hbuilderPlatform = platform === 'h5' ? 'web' : platform
    if (hbuilderPlatform === 'web' && getOption(extraArgs, 'compile') === 'true') {
      throw new Error(`${getHBuilderLabel(sdk)} 的 Web 端不支持 --compile true`)
    }
    const browserArgs: string[] = []
    // HBuilder X 支持内置浏览器，保持默认 Built；HBuilder V CLI 模式不支持内置浏览器，需要自动挑一个浏览器。
    if (sdk === 'hbuilder-v' && hbuilderPlatform === 'web' && !hasBrowserArg(extraArgs)) {
      const browser = resolveDefaultHBuilderBrowser()
      if (browser) {
        browserArgs.push('--browser', browser)
      }
    }
    return ['launch', hbuilderPlatform, '--project', projectPath, ...browserArgs, ...extraArgs]
  }

  if (platform === 'h5:ssr') {
    return ['publish', publishPlatform, '--project', projectPath, '--ssr', 'true', ...extraArgs]
  }
  if (platform.startsWith('app-')) {
    return ['publish', platform, '--type', 'appResource', '--project', projectPath, ...extraArgs]
  }
  return ['publish', publishPlatform, '--project', projectPath, ...extraArgs]
}

export function getOption(args: string[], name: string): string | undefined {
  const flag = `--${name}`
  const index = args.findLastIndex(arg => arg === flag || arg.startsWith(`${flag}=`))
  if (index < 0)
    return
  return args[index] === flag ? args[index + 1] : args[index].slice(flag.length + 1)
}

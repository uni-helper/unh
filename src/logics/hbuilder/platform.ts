import type { BuildPhase } from '@/cli/types'

/** uni-app x（HBuilder V）支持的平台，web 会归一成 h5 */
export const UNI_APP_X_PLATFORMS = ['app-android', 'app-ios', 'app-harmony', 'h5', 'mp-weixin'] as const
export type HBuilderPlatform = typeof UNI_APP_X_PLATFORMS[number] | 'h5:ssr'

function supportedPlatformsHint(command: BuildPhase): string {
  const web = command === 'dev' ? 'web（h5）' : 'h5（web）'
  const labels: string[] = UNI_APP_X_PLATFORMS.map(name => name === 'h5' ? web : name)
  if (command === 'build')
    labels.push('h5:ssr')
  return labels.join('、')
}

/**
 * 把 unh 平台名归一成 uni-app x 的规范平台并校验当前命令是否支持
 */
export function resolveHBuilderPlatform(command: BuildPhase, platform: string): HBuilderPlatform {
  const normalized = platform === 'web' ? 'h5' : platform

  if (normalized === 'h5:ssr') {
    if (command === 'dev') {
      throw new Error(`HBuilder V 不支持在 uni-app x 下以 SSR 方式运行，h5:ssr 仅支持 build。dev 支持的平台：${supportedPlatformsHint('dev')}`)
    }
    return 'h5:ssr'
  }

  const target = UNI_APP_X_PLATFORMS.find(name => name === normalized)
  if (target)
    return target

  throw new Error(`uni-app x 不支持平台 ${platform}，${command} 支持的平台：${supportedPlatformsHint(command)}`)
}

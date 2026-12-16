import type { Platform } from '@/constants'
import type { ProjectInfo } from '@/logics'
import { PLATFORM, PLATFORM_DESCRIPTIONS } from '@/constants'
import { VDOM_HINT } from '@/logics'
import { logger } from '@/utils/log'

export function handlePlatformCommand({ type: project, vaporPlatforms }: ProjectInfo) {
  if (project === 'vdom') {
    logger.warn(VDOM_HINT)
    return
  }

  const platforms: Platform[] = project === 'vapor'
    ? [...vaporPlatforms]
    : [...PLATFORM]
  if (vaporPlatforms.includes('h5'))
    platforms.push('h5:ssr')

  console.table(platforms.map((platform) => {
    let description: string = PLATFORM_DESCRIPTIONS[platform]
    if (project === 'vapor' && platform === 'h5') {
      description += '（别名 web）'
    }
    if (project === 'vapor' && platform === 'h5:ssr') {
      description += '（仅支持 build）'
    }
    return { 平台: platform, 描述: description }
  }))
}

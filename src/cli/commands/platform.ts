import type { Platform } from '@/constants'
import { PLATFORM, PLATFORM_DESCRIPTIONS } from '@/constants'
import { UNI_APP_X_PLATFORMS } from '@/logics'

export function handlePlatformCommand(uniAppX: boolean) {
  const platforms: Platform[] = uniAppX
    ? [...UNI_APP_X_PLATFORMS, 'h5:ssr']
    : [...PLATFORM]

  console.table(platforms.map((platform) => {
    let description: string = PLATFORM_DESCRIPTIONS[platform]
    if (uniAppX && platform === 'h5') {
      description += '（别名 web）'
    }
    if (uniAppX && platform === 'h5:ssr') {
      description += '（仅支持 build）'
    }
    return { 平台: platform, 描述: description }
  }))
}

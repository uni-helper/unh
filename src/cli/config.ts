import type { UniHelperConfig } from '@/config'
import { yellow } from 'kolorist'
import { loadConfig } from 'unconfig'

export async function loadCliConfig(): Promise<UniHelperConfig> {
  const { config } = await loadConfig<UniHelperConfig>({
    sources: [{ files: 'unh.config' }],
    defaults: {},
  })

  if (config.autoGenerate) {
    const keys = Object.keys(config.autoGenerate)
    const scope = keys.length ? keys.map(key => `autoGenerate.${key}`).join('、') : 'autoGenerate'
    console.warn(`${yellow('警告')}: 检测到已废弃的配置项 ${scope}，配置文件会在 dev/build 前自动生成，该项已无任何效果，可以从 unh.config.ts 中删除`)
  }
  return config
}

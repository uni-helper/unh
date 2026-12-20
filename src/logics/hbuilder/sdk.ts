import type { UniAppXSDK, UniHelperConfig } from '@/config/types'

export const DEFAULT_UNI_APP_X_SDK: UniAppXSDK = 'hbuilder-v'

export function isUniAppXSDK(value: unknown): value is UniAppXSDK {
  return value === 'hbuilder-v' || value === 'hbuilder-x'
}

/**
 * 解析 uni-app x 使用的编辑器 SDK，未配置时默认 HBuilder V
 */
export function resolveUniAppXSDK(config?: UniHelperConfig['uniappx']): UniAppXSDK {
  const sdk = config && typeof config === 'object' ? config.sdk : undefined
  if (sdk === undefined)
    return DEFAULT_UNI_APP_X_SDK
  if (isUniAppXSDK(sdk))
    return sdk

  throw new Error(`uniappx.sdk 不支持 ${JSON.stringify(sdk)}，可选：'hbuilder-v'（HBuilder V）、'hbuilder-x'（HBuilder X）`)
}

export function getHBuilderLabel(sdk: UniAppXSDK): string {
  return sdk === 'hbuilder-x' ? 'HBuilder X' : 'HBuilder V'
}

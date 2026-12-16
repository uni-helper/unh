import type { DeployAction, Platform as DeployPlatform } from '@uni-helper/deploy'

// 只导入 SDK 类型。命令帮助和参数校验共用同一份清单，避免提前加载部署 SDK。
export const DEPLOY_PLATFORM_LABELS: Record<DeployPlatform, string> = {
  'mp-weixin': '微信小程序',
  'mp-alipay': '支付宝小程序',
  'mp-toutiao': '字节跳动小程序',
  'mp-baidu': '百度小程序',
  'mp-jd': '京东小程序',
  'mp-dingtalk': '钉钉小程序',
}
export const DEPLOY_PLATFORMS = Object.keys(DEPLOY_PLATFORM_LABELS) as DeployPlatform[]

export const DEPLOY_ACTION_DESCRIPTIONS: Record<DeployAction, string> = {
  upload: '上传代码作为体验版',
  preview: '上传代码作为开发版并生成预览二维码',
  open: '打开小程序开发者工具',
}
export const DEPLOY_ACTION_HINTS = Object.entries(DEPLOY_ACTION_DESCRIPTIONS)
  .map(([action, description]) => `${action}（${description}）`)

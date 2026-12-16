import type { UniHelperConfig } from '@/config'
import type { Platform } from '@/constants'
import process from 'node:process'
import { spawn } from 'cross-spawn'
import { bold } from 'kolorist'
import { join, resolve } from 'pathe'
import { isMacOS } from 'std-env'
import { PLATFORM_DESCRIPTIONS } from '@/constants'
import { ensureJsonSync } from '@/utils'
import { findSoftwareInstallLocation } from '@/utils/findSoftware'
import { logger } from '@/utils/log'

export function openMPDevtools(platform: Platform, outputDir: string, config: UniHelperConfig['mpDevTools']) {
  if (!config?.open || !platform.startsWith('mp'))
    return
  if (platform !== 'mp-weixin') {
    const name = PLATFORM_DESCRIPTIONS[platform]?.replace(/小程序$/, '') ?? platform
    logger.warn(`暂不支持自动打开${bold(`${name}开发者工具`)}`)
    logger.info('支持的平台: mp-weixin')
    return
  }

  try {
    const installPath = findSoftwareInstallLocation(isMacOS ? 'wechatwebdevtools' : '微信开发者工具')
    if (!installPath) {
      logger.error(`${platform} 开发者工具未安装或无法检测到`)
      return
    }

    const custom = config.cliPath?.[platform]
    const cliPath = custom
      ? typeof custom === 'string' ? custom : custom[isMacOS ? 'mac' : 'windows']
      : join(installPath, isMacOS ? 'Contents/MacOS/cli' : 'cli.bat')
    if (!cliPath)
      return

    const projectPath = resolve(process.cwd(), outputDir)
    ensureJsonSync(join(projectPath, 'project.config.json'), {
      appid: 'touristappid',
      projectname: 'empty',
    })

    const child = spawn(cliPath, ['open', '--project', projectPath], {
      stdio: 'inherit',
      cwd: process.cwd(),
    })

    function onClose(code: number | null) {
      if (code !== 0) {
        logger.error(`微信开发者工具打开失败，退出码: ${code}`)
        logger.info('请检查开发者工具服务端口是否已开启')
        logger.info('具体操作: 开发者工具 -> 设置 -> 安全设置 -> 开启服务端口')
      }
    }

    child.once('close', onClose)
    child.once('error', (error) => {
      child.off('close', onClose)
      logger.error(`微信开发者工具打开失败: ${error.message}`)
      logger.info('请检查开发者工具是否已安装并配置正确路径')
    })
  }
  catch (error) {
    logger.error(`微信开发者工具打开失败: ${error instanceof Error ? error.message : error}`)
  }
}

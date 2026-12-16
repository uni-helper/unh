import type { UniHelperConfig } from '@/config/types'
import fs from 'node:fs'
import os from 'node:os'
import nodePath from 'node:path'
import process from 'node:process'
import { isMacOS, isWindows } from 'std-env'
import { findSoftwareInstallLocation } from '@/libs/devtools/utils/findSoftware'

const MAC_CLI_SUFFIX = ['Contents', 'Resources', 'app', 'bin', 'cli'] as const
const WINDOWS_CLI_SUFFIX = ['bin', 'cli.cmd'] as const

function getMacCliCandidates(): string[] {
  const appDirs = ['/Applications', nodePath.posix.join(os.homedir(), 'Applications')]
  const appNames = ['HBuilderV', 'HBuilderV-Alpha']
  return appDirs.flatMap(dir =>
    appNames.map(appName => nodePath.posix.join(dir, `${appName}.app`, ...MAC_CLI_SUFFIX)),
  )
}

// cli.cmd 是通用名称，只接受 HBuilder V 安装目录下的脚本，不试运行 PATH 中的陌生命令。
function findWindowsCliOnPath(): string | undefined {
  for (const entry of (process.env.PATH ?? '').split(';')) {
    const dir = entry.trim().replace(/^"|"$/g, '')
    if (!nodePath.win32.isAbsolute(dir) || nodePath.win32.basename(dir).toLowerCase() !== 'bin') {
      continue
    }
    const cli = nodePath.win32.join(dir, 'cli.cmd')
    if (fs.existsSync(cli) && ['HBuilderV', 'HBuilder V', 'HBuilderV-Alpha'].some(name =>
      fs.existsSync(nodePath.win32.join(dir, '..', `${name}.exe`)),
    )) {
      return cli
    }
  }
}

function getWindowsCliCandidates(): string[] {
  const installPaths = ['HBuilder V', 'HBuilderV']
    .map(name => findSoftwareInstallLocation({ mac: name, windows: name }))
    .filter((installPath): installPath is string => Boolean(installPath))

  return [...new Set(installPaths)].map(installPath =>
    nodePath.win32.join(installPath, ...WINDOWS_CLI_SUFFIX),
  )
}

/**
 * 解析 HBuilder V CLI 可执行文件路径
 *
 * 优先级：配置 hbuilder.cliPath → 环境变量 HBUILDERV_HOME → Windows PATH → 默认安装位置。
 * 显式配置了来源但文件不存在时直接报错，不回退到其他位置。
 */
export function resolveHBuilderCliPath(hbuilder?: UniHelperConfig['hbuilder']): string {
  if (!isMacOS && !isWindows) {
    throw new Error('HBuilder V 仅支持 macOS 和 Windows，当前系统无法通过 HBuilder V CLI 运行 uni-app x 项目')
  }

  const configured = hbuilder?.cliPath
  if (configured) {
    const configuredPath = typeof configured === 'string' ? configured : (isWindows ? configured.windows : configured.mac)
    if (fs.existsSync(configuredPath)) {
      return configuredPath
    }
    throw new Error(`未找到 HBuilder V CLI：${configuredPath}（来自配置 hbuilder.cliPath），请检查路径是否正确`)
  }

  const home = process.env.HBUILDERV_HOME
  if (home) {
    const envPath = isWindows ? nodePath.win32.join(home, 'cli.cmd') : nodePath.posix.join(home, 'cli')
    if (fs.existsSync(envPath)) {
      return envPath
    }
    throw new Error(`未找到 HBuilder V CLI：${envPath}（来自环境变量 HBUILDERV_HOME=${home}），请检查路径是否正确`)
  }

  if (isWindows) {
    const fromPath = findWindowsCliOnPath()
    if (fromPath) {
      return fromPath
    }
  }

  const candidates = isMacOS ? getMacCliCandidates() : getWindowsCliCandidates()
  const cliPath = candidates.find(candidate => fs.existsSync(candidate))
  if (cliPath) {
    return cliPath
  }

  const tried = candidates.length > 0 ? `\n已尝试以下位置：\n${candidates.map(candidate => `  - ${candidate}`).join('\n')}` : ''
  throw new Error(
    `未找到 HBuilder V CLI（需要 HBuilder V 5.36+）${tried}\n请在 unh.config.ts 中配置 hbuilder.cliPath，或设置环境变量 HBUILDERV_HOME 指向 HBuilder V 的 bin 目录`,
  )
}

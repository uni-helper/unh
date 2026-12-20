import type { HBuilderConfig, UniAppXSDK } from '@/config/types'
import fs from 'node:fs'
import os from 'node:os'
import nodePath from 'node:path'
import process from 'node:process'
import { isLinux, isMacOS, isWindows } from 'std-env'
import { findSoftwareInstallLocation } from '@/utils/findSoftware'
import { DEFAULT_UNI_APP_X_SDK } from './sdk'

interface HBuilderCliSpec {
  label: string
  configKey: 'hbuilderV' | 'hbuilderX'
  envHome: string
  envHomeHint: string
  linuxSupported: boolean
  macAppNames: string[]
  macCliSuffix: string[]
  windowsInstallNames: string[]
  windowsCliName: string
  windowsInstallCli: string[]
  windowsMainExes: string[]
  windowsPathRequiresBin: boolean
  versionHint: string
}

const CLI_SPECS: Record<UniAppXSDK, HBuilderCliSpec> = {
  'hbuilder-v': {
    label: 'HBuilder V',
    configKey: 'hbuilderV',
    envHome: 'HBUILDERV_HOME',
    envHomeHint: 'bin 目录',
    linuxSupported: false,
    macAppNames: ['HBuilderV', 'HBuilderV-Alpha'],
    macCliSuffix: ['Contents', 'Resources', 'app', 'bin', 'cli'],
    windowsInstallNames: ['HBuilder V', 'HBuilderV'],
    windowsCliName: 'cli.cmd',
    windowsInstallCli: ['bin', 'cli.cmd'],
    windowsMainExes: ['HBuilderV.exe', 'HBuilder V.exe', 'HBuilderV-Alpha.exe'],
    windowsPathRequiresBin: true,
    versionHint: '需要 HBuilder V 5.36+',
  },
  'hbuilder-x': {
    label: 'HBuilder X',
    configKey: 'hbuilderX',
    envHome: 'HX_HOME',
    envHomeHint: 'cli 所在目录',
    linuxSupported: true,
    macAppNames: ['HBuilderX', 'HBuilderX-Alpha'],
    macCliSuffix: ['Contents', 'MacOS', 'cli'],
    windowsInstallNames: ['HBuilderX', 'HBuilder X'],
    windowsCliName: 'cli.exe',
    windowsInstallCli: ['cli.exe'],
    windowsMainExes: ['HBuilderX.exe', 'HBuilder X.exe', 'HBuilderX-Alpha.exe'],
    windowsPathRequiresBin: false,
    versionHint: '需要 HBuilder X 5.0+',
  },
}

function getMacCliCandidates(spec: HBuilderCliSpec): string[] {
  const appDirs = ['/Applications', nodePath.posix.join(os.homedir(), 'Applications')]
  return appDirs.flatMap(dir =>
    spec.macAppNames.map(appName => nodePath.posix.join(dir, `${appName}.app`, ...spec.macCliSuffix)),
  )
}

// cli.cmd / cli.exe 是通用名称，只接受同目录下带有对应编辑器主程序的脚本，不试运行 PATH 中的陌生命令。
function findWindowsCliOnPath(spec: HBuilderCliSpec): string | undefined {
  for (const entry of (process.env.PATH ?? '').split(';')) {
    const dir = entry.trim().replace(/^"|"$/g, '')
    if (!nodePath.win32.isAbsolute(dir)) {
      continue
    }
    if (spec.windowsPathRequiresBin && nodePath.win32.basename(dir).toLowerCase() !== 'bin') {
      continue
    }
    const cli = nodePath.win32.join(dir, spec.windowsCliName)
    if (!fs.existsSync(cli)) {
      continue
    }
    const installDir = spec.windowsPathRequiresBin ? nodePath.win32.join(dir, '..') : dir
    if (spec.windowsMainExes.some(name => fs.existsSync(nodePath.win32.join(installDir, name)))) {
      return cli
    }
  }
}

function getWindowsCliCandidates(spec: HBuilderCliSpec): string[] {
  const installPaths = spec.windowsInstallNames
    .map(findSoftwareInstallLocation)
    .filter((installPath): installPath is string => Boolean(installPath))

  return [...new Set(installPaths)].map(installPath =>
    nodePath.win32.join(installPath, ...spec.windowsInstallCli),
  )
}

/**
 * 解析 HBuilder CLI 可执行文件路径
 *
 * 优先级：配置 uniappx.hbuilderV.cliPath / uniappx.hbuilderX.cliPath → 环境变量 HBUILDERV_HOME / HX_HOME
 * → Windows PATH → 默认安装位置。显式配置了来源但文件不存在时直接报错，不回退到其他位置。
 */
export function resolveHBuilderCliPath(
  hbuilder?: HBuilderConfig,
  sdk: UniAppXSDK = DEFAULT_UNI_APP_X_SDK,
): string {
  const spec = CLI_SPECS[sdk]
  if (!isMacOS && !isWindows && !(isLinux && spec.linuxSupported)) {
    throw new Error(`${spec.label} 仅支持 macOS 和 Windows，当前系统无法通过 ${spec.label} CLI 运行 uni-app x 项目`)
  }

  const configured = hbuilder?.cliPath
  if (configured) {
    let configuredPath: string
    if (typeof configured === 'string') {
      configuredPath = configured
    }
    else if (isMacOS || isWindows) {
      configuredPath = isWindows ? configured.windows : configured.mac
    }
    else {
      throw new Error(`${spec.label} 在 Linux 上请将 uniappx.${spec.configKey}.cliPath 配置为 CLI 文件路径字符串`)
    }
    if (fs.existsSync(configuredPath)) {
      return configuredPath
    }
    throw new Error(`未找到 ${spec.label} CLI：${configuredPath}（来自配置 uniappx.${spec.configKey}.cliPath），请检查路径是否正确`)
  }

  const home = process.env[spec.envHome]
  if (home) {
    const envPath = isWindows
      ? nodePath.win32.join(home, spec.windowsCliName)
      : nodePath.posix.join(home, 'cli')
    if (fs.existsSync(envPath)) {
      return envPath
    }
    throw new Error(`未找到 ${spec.label} CLI：${envPath}（来自环境变量 ${spec.envHome}=${home}），请检查路径是否正确`)
  }

  if (isWindows) {
    const fromPath = findWindowsCliOnPath(spec)
    if (fromPath) {
      return fromPath
    }
  }

  const candidates = isMacOS ? getMacCliCandidates(spec) : isWindows ? getWindowsCliCandidates(spec) : []
  const cliPath = candidates.find(candidate => fs.existsSync(candidate))
  if (cliPath) {
    return cliPath
  }

  const tried = candidates.length > 0 ? `\n已尝试以下位置：\n${candidates.map(candidate => `  - ${candidate}`).join('\n')}` : ''
  throw new Error(
    `未找到 ${spec.label} CLI（${spec.versionHint}）${tried}\n请在 unh.config.ts 中配置 uniappx.${spec.configKey}.cliPath，或设置环境变量 ${spec.envHome} 指向 ${spec.label} 的 ${spec.envHomeHint}`,
  )
}

import type { Buffer } from 'node:buffer'
import type { UniHelperConfig } from '@/config/types'
import type { Platform } from '@/constants'
import fs from 'node:fs'
import os from 'node:os'
import nodePath from 'node:path'
import process from 'node:process'
import { spawn } from 'cross-spawn'
import { isMacOS, isWindows } from 'std-env'
import { TERMINAL_DEV_FLAG } from '@/constants/terminal'
import { findSoftwareInstallLocation } from '@/libs/devtools/utils/findSoftware'

export type HBuilderCommand = 'dev' | 'build'

export interface HBuilderRunResult {
  ok: boolean
  stage?: 'open' | 'command'
  code: number | null
  signal: NodeJS.Signals | null
  error?: Error
  stdout?: string
  stderr?: string
}

/** uni-app x（HBuilder V）支持的平台，web 会归一成 h5 */
const UNI_APP_X_PLATFORMS = ['app-android', 'app-ios', 'app-harmony', 'h5', 'mp-weixin'] as const
const UNI_APP_X_APP_PLATFORMS: readonly string[] = ['app-android', 'app-ios', 'app-harmony']

const MAC_CLI_SUFFIX = ['Contents', 'Resources', 'app', 'bin', 'cli'] as const
const WINDOWS_CLI_SUFFIX = ['bin', 'cli.cmd'] as const

function supportedPlatformsHint(command: HBuilderCommand): string {
  return command === 'dev'
    ? 'app-android、app-ios、app-harmony、web（h5）、mp-weixin'
    : 'app-android、app-ios、app-harmony、h5（web）、mp-weixin、h5:ssr'
}

/**
 * 把 unh 平台名归一成 uni-app x 的规范平台并校验当前命令是否支持
 */
export function resolveHBuilderPlatform(command: HBuilderCommand, platform: string): Platform {
  const normalized = platform === 'web' ? 'h5' : platform

  if (normalized === 'h5:ssr') {
    if (command === 'dev') {
      throw new Error(`HBuilder V 不支持在 uni-app x 下以 SSR 方式运行，h5:ssr 仅支持 build。dev 支持的平台：${supportedPlatformsHint('dev')}`)
    }
    return 'h5:ssr'
  }

  if ((UNI_APP_X_PLATFORMS as readonly string[]).includes(normalized)) {
    return normalized as Platform
  }

  throw new Error(`uni-app x 不支持平台 ${platform}，${command} 支持的平台：${supportedPlatformsHint(command)}`)
}

function stripModeArgs(args: string[]): string[] {
  const result: string[] = []
  for (let i = 0; i < args.length; i++) {
    const arg = args[i]
    if (arg === '-m' || arg === '--mode') {
      i += 1
      continue
    }
    if (arg.startsWith('--mode=')) {
      continue
    }
    result.push(arg)
  }
  return result
}

/**
 * 组装 HBuilder V CLI 的 argv（不含可执行文件），直接以数组形式交给子进程
 */
export function composeHBuilderArgs(
  command: HBuilderCommand,
  platform: Platform,
  rawArgs: string[],
  projectPath: string,
): string[] {
  const extraArgs = stripModeArgs(rawArgs)

  if (command === 'dev') {
    const hbuilderPlatform = platform === 'h5' ? 'web' : platform
    if (hbuilderPlatform !== 'web' && hbuilderPlatform !== 'mp-weixin' && !UNI_APP_X_APP_PLATFORMS.includes(hbuilderPlatform)) {
      throw new Error(`uni-app x 不支持平台 ${platform}，dev 支持的平台：${supportedPlatformsHint('dev')}`)
    }
    return ['launch', hbuilderPlatform, '--project', projectPath, ...extraArgs]
  }

  if (platform === 'h5') {
    return ['publish', 'h5', '--project', projectPath, ...extraArgs]
  }
  if (platform === 'h5:ssr') {
    return ['publish', 'h5', '--project', projectPath, '--ssr', 'true', ...extraArgs]
  }
  if (platform === 'mp-weixin') {
    return ['publish', 'mp-weixin', '--project', projectPath, ...extraArgs]
  }
  if (UNI_APP_X_APP_PLATFORMS.includes(platform)) {
    return ['publish', platform, '--type', 'appResource', '--project', projectPath, ...extraArgs]
  }
  throw new Error(`uni-app x 不支持平台 ${platform}，build 支持的平台：${supportedPlatformsHint('build')}`)
}

/**
 * 生成用于日志回显的命令字符串，含空格的参数加引号；执行时不使用这个字符串
 */
export function formatHBuilderCommand(cliPath: string, args: string[]): string {
  return [cliPath, ...args]
    .map(arg => (/\s/.test(arg) ? `"${arg}"` : arg))
    .join(' ')
}

function getMacCliCandidates(): string[] {
  const appDirs = ['/Applications', nodePath.posix.join(os.homedir(), 'Applications')]
  const appNames = ['HBuilderV', 'HBuilderV-Alpha']
  return appDirs.flatMap(dir =>
    appNames.map(appName => nodePath.posix.join(dir, `${appName}.app`, ...MAC_CLI_SUFFIX)),
  )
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
 * 优先级：配置 hbuilder.cliPath → 环境变量 HBUILDERV_HOME → 系统默认安装位置。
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

interface HBuilderSpawnOptions {
  cwd: string
  stdio: 'inherit' | 'pipe'
  onStdoutChunk?: (chunk: string) => void
}

interface HBuilderSpawnResult {
  code: number | null
  signal: NodeJS.Signals | null
  error?: Error
  stdout: string
  stderr: string
}

function spawnHBuilder(cliPath: string, args: string[], options: HBuilderSpawnOptions): Promise<HBuilderSpawnResult> {
  const { cwd, stdio, onStdoutChunk } = options

  return new Promise((resolve) => {
    const child = spawn(cliPath, args, {
      cwd,
      stdio,
      env: process.env,
    })

    let stdout = ''
    let stderr = ''

    if (stdio === 'pipe') {
      child.stdout?.on('data', (chunk: Buffer) => {
        process.stdout.write(chunk)
        const text = chunk.toString()
        stdout += text
        onStdoutChunk?.(text)
      })
      child.stderr?.on('data', (chunk: Buffer) => {
        process.stderr.write(chunk)
        stderr += chunk.toString()
      })
    }

    child.on('error', (error) => {
      resolve({ code: null, signal: null, error, stdout, stderr })
    })

    child.on('close', (code, signal) => {
      resolve({ code, signal, stdout, stderr })
    })
  })
}

async function openHBuilderProject(cliPath: string, projectPath: string): Promise<HBuilderRunResult> {
  const result = await spawnHBuilder(cliPath, ['project', 'open', '--path', projectPath], {
    cwd: projectPath,
    stdio: 'inherit',
  })

  return {
    ok: !result.error && result.code === 0,
    stage: 'open',
    code: result.code,
    signal: result.signal,
    error: result.error,
    stdout: result.stdout,
    stderr: result.stderr,
  }
}

/**
 * 通过 HBuilder V 运行 uni-app x 项目（dev）
 *
 * 先导入项目再执行 `cli launch`。实测 `cli launch` 会阻塞并持续输出运行日志，
 * 以 stdout 出现 `ready in` 作为就绪信号触发 onStarted（与 uni dev 一致）。
 * 就绪前退出（例如缺少开发者工具、扩展未安装，此时 CLI 仍可能返回 0）视为失败。
 */
export async function runHBuilderDev(
  cliPath: string,
  projectPath: string,
  args: string[],
  onStarted: () => void | Promise<void>,
): Promise<HBuilderRunResult> {
  const openResult = await openHBuilderProject(cliPath, projectPath)
  if (!openResult.ok) {
    return openResult
  }

  let started = false
  let startedPromise: Promise<void> | undefined
  let outputTail = ''

  const result = await spawnHBuilder(cliPath, args, {
    cwd: projectPath,
    stdio: 'pipe',
    onStdoutChunk: (chunk) => {
      if (started) {
        return
      }
      outputTail = (outputTail + chunk).slice(-1024)
      if (outputTail.includes(TERMINAL_DEV_FLAG)) {
        started = true
        startedPromise = Promise.resolve(onStarted())
      }
    },
  })

  if (startedPromise) {
    await startedPromise
  }

  if (result.error || !started || result.code !== 0) {
    return {
      ok: false,
      stage: 'command',
      code: result.code,
      signal: result.signal,
      error: result.error,
      stdout: result.stdout,
      stderr: result.stderr,
    }
  }

  return {
    ok: true,
    stage: 'command',
    code: result.code,
    signal: result.signal,
    stdout: result.stdout,
    stderr: result.stderr,
  }
}

/**
 * 通过 HBuilder V 发行 uni-app x 项目（build）
 *
 * 先导入项目再执行 `cli publish`。
 */
export async function runHBuilderBuild(
  cliPath: string,
  projectPath: string,
  args: string[],
): Promise<HBuilderRunResult> {
  const openResult = await openHBuilderProject(cliPath, projectPath)
  if (!openResult.ok) {
    return openResult
  }

  const result = await spawnHBuilder(cliPath, args, {
    cwd: projectPath,
    stdio: 'pipe',
  })

  return {
    ok: !result.error && result.code === 0,
    stage: 'command',
    code: result.code,
    signal: result.signal,
    error: result.error,
    stdout: result.stdout,
    stderr: result.stderr,
  }
}

/**
 * 生成 HBuilder V 命令失败时的中文提示
 */
export function getHBuilderFailureMessage(result: HBuilderRunResult): string {
  const action = result.stage === 'open' ? '导入项目' : '执行命令'
  if (result.error) {
    return `HBuilder V ${action}失败: ${result.error.message}`
  }
  if (result.signal) {
    return `HBuilder V ${action}被信号 ${result.signal} 终止`
  }
  if (result.code === 0) {
    return `HBuilder V ${action}失败，请查看上方输出`
  }
  return `HBuilder V ${action}失败，退出码: ${result.code}`
}

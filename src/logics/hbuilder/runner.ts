import type { UniAppXSDK } from '@/config/types'
import process from 'node:process'
import { stripVTControlCharacters } from 'node:util'
import { getOption } from './args'
import { watchBuildOutput } from './artifact'
import {
  HBUILDER_LOG_PREFIX,
  HBUILDER_READY_PATTERN,
  isCompileSuccess,
  isFailureLine,
  isPublishSuccess,
  isUploadSuccess,
  matchesLaunchStatus,
} from './output'
import { DEFAULT_UNI_APP_X_SDK, getHBuilderLabel } from './sdk'
import { spawnHBuilder } from './spawn'

export interface HBuilderRunResult {
  ok: boolean
  stage: 'open' | 'command'
  code: number | null
  signal: NodeJS.Signals | null
  error?: Error
}

async function openHBuilderProject(cliPath: string, projectPath: string, sdk: UniAppXSDK): Promise<HBuilderRunResult> {
  if (sdk === 'hbuilder-x') {
    // HBuilder X 的 CLI 命令依赖 HBuilder X 已启动，重复调用 open 不会影响已运行的实例。
    await spawnHBuilder(cliPath, ['open'], {
      cwd: projectPath,
      quiet: true,
    })
  }

  const { stdout, stderr, ...result } = await spawnHBuilder(cliPath, ['project', 'open', '--path', projectPath], {
    cwd: projectPath,
    quiet: true,
  })

  // 已导入的项目可能静默退出，导入失败也可能返回 0。
  const failed = stripVTControlCharacters(`${stdout}\n${stderr}`).split(/\r?\n/).some(line => isFailureLine(line.replace(HBUILDER_LOG_PREFIX, '')))
  const ok = !result.error && !result.signal && result.code === 0 && !failed
  if (!ok) {
    if (stdout)
      process.stdout.write(stdout)
    if (stderr)
      process.stderr.write(stderr)
  }
  return { ...result, ok, stage: 'open' }
}

/** 仅在编译完成却未收到就绪行时查询，避免把之前运行的实例当成本次启动成功。 */
async function checkRunning(cliPath: string, cwd: string, args: string[], signal: AbortSignal) {
  const result = await spawnHBuilder(cliPath, ['launch', 'status', '--project', cwd, '--json', 'true'], {
    cwd,
    quiet: true,
    signal: AbortSignal.any([signal, AbortSignal.timeout(3000)]),
  })
  return result.code === 0 && matchesLaunchStatus(result.stdout, cwd, args)
}

export async function runHBuilderDev(
  cliPath: string,
  projectPath: string,
  args: string[],
  onStarted: () => void | Promise<void>,
  sdk: UniAppXSDK = DEFAULT_UNI_APP_X_SDK,
): Promise<HBuilderRunResult> {
  const open = await openHBuilderProject(cliPath, projectPath, sdk)
  if (!open.ok)
    return open

  const compileOnly = getOption(args, 'compile') === 'true'
  const continueOnError = getOption(args, 'continue-on-error') === 'true'
  const launch = new AbortController()
  const status = new AbortController()
  let timer: ReturnType<typeof setTimeout> | undefined
  let started: Promise<void> | undefined
  let hookError: Error | undefined
  let compiled = false
  let failed = false

  function stopChecking() {
    clearTimeout(timer)
    status.abort()
  }

  function start() {
    if (started || failed)
      return
    stopChecking()
    // 立即接住拒绝，避免在常驻进程结束之前触发未处理的 Promise 异常。
    started = Promise.resolve().then(onStarted).catch((error) => {
      hookError = new Error(`onDevAfter 执行失败：${error instanceof Error ? error.message : String(error)}`)
      launch.abort()
    })
  }

  function scheduleCheck(attempt = 1) {
    timer = setTimeout(async () => {
      const running = await checkRunning(cliPath, projectPath, args, status.signal).catch(() => false)
      if (status.signal.aborted || failed)
        return
      if (running)
        start()
      else if (attempt < 3)
        scheduleCheck(attempt + 1)
    }, 1000)
  }

  const { code, signal, error } = await spawnHBuilder(cliPath, args, {
    cwd: projectPath,
    dev: true,
    signal: launch.signal,
    onLine(line, stream) {
      // 就绪后的应用日志不再参与启动判定。
      if (started)
        return
      if (isFailureLine(line)) {
        failed = true
        clearTimeout(timer)
        timer = undefined
        return
      }
      if (stream !== 'stdout')
        return
      if (isCompileSuccess(line)) {
        if (continueOnError)
          failed = false
        compiled = true
        if (!compileOnly && !timer && !failed)
          scheduleCheck()
      }
      if (HBUILDER_READY_PATTERN.test(line)
        || (args[1].startsWith('app-') && /^(?:应用|App)启动成功[。！!]?$/i.test(line.trim()))
        || (args[1] === 'mp-weixin' && /^微信开发者工具启动成功[。！!]?$/.test(line.trim()))) {
        compiled = true
        if (!compileOnly)
          start()
      }
    },
  })
  stopChecking()
  const success = !error && !signal && code === 0 && !failed
  if (compileOnly && compiled && success)
    start()
  await started
  return { ok: success && !!started && !hookError, stage: 'command', code, signal, error: hookError ?? error }
}

export async function runHBuilderBuild(
  cliPath: string,
  projectPath: string,
  args: string[],
  sdk: UniAppXSDK = DEFAULT_UNI_APP_X_SDK,
): Promise<HBuilderRunResult> {
  const open = await openHBuilderProject(cliPath, projectPath, sdk)
  if (!open.ok)
    return open

  const upload = getOption(args, 'upload') === 'true' || getOption(args, 'webHosting') === 'true'
  // 要求上传时，不能用本地产物或编译成功提示替代上传确认。
  const hasNewOutput = upload ? undefined : watchBuildOutput(projectPath, args[1])
  const isSuccess = upload ? isUploadSuccess : isPublishSuccess
  let failed = false
  let confirmed = false
  const result = await spawnHBuilder(cliPath, args, {
    cwd: projectPath,
    onLine(line) {
      failed ||= isFailureLine(line)
      confirmed ||= isSuccess(line)
    },
  })

  const { code, signal, error } = result
  const completed = confirmed || (hasNewOutput?.() ?? false)
  const ok = !error && !signal && code === 0 && !failed && completed
  const unconfirmed = code === 0 && !failed && !completed
  return {
    ok,
    stage: 'command',
    code,
    signal,
    error: unconfirmed ? new Error(upload ? '未确认上传成功' : '未收到发行成功提示，也未检测到本次构建产物') : error,
  }
}

export function getHBuilderFailureMessage(
  result: HBuilderRunResult,
  sdk: UniAppXSDK = DEFAULT_UNI_APP_X_SDK,
): string {
  const label = getHBuilderLabel(sdk)
  const action = result.stage === 'open' ? '导入项目' : '执行命令'
  if (result.error) {
    return `${label} ${action}失败: ${result.error.message}`
  }
  if (result.signal) {
    return `${label} ${action}被信号 ${result.signal} 终止`
  }
  if (result.code === 0) {
    return `${label} ${action}失败，请查看上方输出`
  }
  return `${label} ${action}失败，退出码: ${result.code}`
}

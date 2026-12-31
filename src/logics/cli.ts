import type { Buffer } from 'node:buffer'
import process from 'node:process'
import { StringDecoder } from 'node:string_decoder'
import { spawn, spawnSync } from 'cross-spawn'
import { createUniDevOutputProcessor } from './terminal'

function uniOptions<T extends 'pipe' | 'inherit'>(stdio: T) {
  const env: NodeJS.ProcessEnv = { ...process.env, UNI_HBUILDERX_LANGID: 'zh-CN', FORCE_COLOR: '1' }
  delete env.NO_COLOR
  return {
    stdio,
    cwd: process.cwd(),
    env,
  }
}

/**
 * 执行 uni 开发命令。
 *
 * 首次输出 `ready in` 时触发 `onStarted` 并在其完成后 resolve；
 * `onStarted` 抛错时终止子进程并 reject；子进程在启动完成前退出或启动失败时 reject。
 */
export function executeUniCommandOnDev(
  args: string[],
  onOutputDir: (dir: string) => void,
  onStarted?: () => void | Promise<void>,
): Promise<void> {
  const { promise, resolve, reject } = Promise.withResolvers<void>()
  let settled = false
  let started = false
  const settle = (error?: Error) => {
    if (settled)
      return
    settled = true
    if (error)
      reject(error)
    else
      resolve()
  }

  const child = spawn('uni', args, uniOptions('pipe'))
  const { stdout, stderr } = child
  const stdoutDecoder = new StringDecoder('utf8')
  const stderrDecoder = new StringDecoder('utf8')

  function triggerStarted() {
    if (started)
      return
    started = true
    Promise.resolve()
      .then(() => onStarted?.())
      .then(
        () => settle(),
        (error) => {
          child.kill?.()
          settle(error instanceof Error ? error : new Error(String(error)))
        },
      )
  }

  const processor = createUniDevOutputProcessor(onOutputDir, triggerStarted)

  stdout.on('data', (data: Buffer) => {
    const formatted = processor.process(stdoutDecoder.write(data))
    if (formatted)
      process.stdout.write(formatted)
  })
  stderr.on('data', (data: Buffer) => {
    const text = stderrDecoder.write(data)
    if (text)
      process.stderr.write(text)
  })
  child.on('error', error => settle(error))
  child.on('close', (code, signal) => {
    const stdoutTail = processor.process(stdoutDecoder.end()) + processor.flush()
    if (stdoutTail)
      process.stdout.write(stdoutTail)
    const stderrTail = stderrDecoder.end()
    if (stderrTail)
      process.stderr.write(stderrTail)

    if (started) {
      if (settled && (signal || (code !== null && code !== 0)))
        process.exitCode = code || 1
      return
    }
    const reason = signal ? `信号: ${signal}` : `退出码: ${code ?? 'unknown'}`
    settle(new Error(`uni 命令在启动完成前退出（${reason}）`))
  })
  stdout.on('error', error => settle(error))
  stderr.on('error', error => settle(error))
  return promise
}

/**
 * 执行 uni 构建命令。
 *
 * 命令启动失败、被信号终止或以非零状态退出时抛出错误。
 */
export function executeUniCommandOnBuild(args: string[]) {
  const result = spawnSync('uni', args, uniOptions('inherit'))
  if (result.error)
    throw result.error
  if (result.status !== 0) {
    const reason = result.signal ? `信号: ${result.signal}` : `退出码: ${result.status ?? 'unknown'}`
    throw new Error(`uni 命令执行失败（${reason}）`)
  }
}

function isBooleanFlag(arg: string, options?: Record<string, any>): boolean {
  if (arg.startsWith('--no-'))
    return true
  if (!options)
    return false
  const rawName = arg.replace(/^-+/, '')
  const camelName = rawName.replace(/-([a-z])/g, (_, char: string) => char.toUpperCase())
  return typeof options[rawName] === 'boolean' || typeof options[camelName] === 'boolean'
}

/**
 * 从原始 argv 中移除命令名和平台位置参数，保留其余参数。
 *
 * 选项可以写在平台之前或之后。扫描时跳过带值选项的值，避免把与平台同名的选项值删除。
 */
export function getRawOptions(argv: string[], platform?: string, options?: Record<string, any>): string[] {
  const args = argv.slice(3)
  if (!platform)
    return args
  if (args[0] === platform)
    return args.slice(1)

  const result: string[] = []
  let removed = false
  for (let i = 0; i < args.length; i++) {
    const arg = args[i]!
    if (arg === '--') {
      result.push(...args.slice(i))
      break
    }
    if (arg.startsWith('-')) {
      result.push(arg)
      const next = args[i + 1]
      if (!arg.includes('=') && !isBooleanFlag(arg, options) && next !== undefined && !next.startsWith('-')) {
        result.push(next)
        i++
      }
      continue
    }
    if (!removed) {
      removed = true
      continue
    }
    result.push(arg)
  }
  return result
}

import process from 'node:process'
import { spawn, sync } from 'cross-spawn'
import { TERMINAL_DEV_FLAG, TERMINAL_SKIP_OUTPUTS } from '@/constants/terminal'
import { formatUniDevOutput } from './terminal'

function uniOptions<T extends 'pipe' | 'inherit'>(stdio: T) {
  return {
    stdio,
    cwd: process.cwd(),
    env: Object.assign({}, process.env, { FORCE_COLOR: true, UNI_HBUILDERX_LANGID: 'zh-CN' }),
  }
}

/**
 * 执行 uni 开发命令。
 *
 * 输出包含 `ready in` 时 resolve。子进程在启动完成前退出或启动失败时 reject。
 */
export function executeUniCommandOnDev(args: string[], onOutputDir: (dir: string) => void): Promise<void> {
  return new Promise((resolve, reject) => {
    let settled = false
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
    stdout.on('data', (data) => {
      const output = data.toString()
      if (output.includes(TERMINAL_DEV_FLAG))
        settle()
      if (!TERMINAL_SKIP_OUTPUTS.some(skip => output.includes(skip)))
        process.stdout.write(formatUniDevOutput(output, onOutputDir))
    })
    stderr.on('data', data => process.stderr.write(data.toString()))
    child.on('error', error => settle(error))
    child.on('close', (code, signal) => {
      if (settled)
        return
      const reason = signal ? `信号: ${signal}` : `退出码: ${code ?? 'unknown'}`
      settle(new Error(`uni 命令在启动完成前退出（${reason}）`))
    })
    stdout.on('error', error => settle(error))
    stderr.on('error', error => settle(error))
  })
}

/**
 * 执行 uni 构建命令。
 *
 * 命令启动失败、被信号终止或以非零状态退出时抛出错误。
 */
export function executeUniCommandOnBuild(args: string[]) {
  const result = sync('uni', args, uniOptions('inherit'))
  if (result.error)
    throw result.error
  if (result.status !== 0) {
    const reason = result.signal ? `信号: ${result.signal}` : `退出码: ${result.status ?? 'unknown'}`
    throw new Error(`uni 命令执行失败（${reason}）`)
  }
}

/**
 * 从原始 argv 中移除命令名和平台位置参数，保留其余参数。
 *
 * 选项可以写在平台之前或之后。扫描时跳过选项的值，避免把与平台同名的选项值删除。
 */
export function getRawOptions(argv: string[], platform?: string): string[] {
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
      if (!arg.includes('=') && next !== undefined && !next.startsWith('-')) {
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

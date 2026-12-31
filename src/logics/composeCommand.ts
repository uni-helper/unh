import type { BuildPhase } from '@/cli/types'
import process from 'node:process'
import { spawnSync } from 'cross-spawn'
import { resolveUniPlatform } from './platform'

const SENSITIVE_OPTION_PATTERN = /^--[\w.-]*(?:private[-_]?key|token|secret|password)$/i

export function runPkg(name: string) {
  const [manager, version] = (process.env.npm_config_user_agent ?? '').split(' ', 1)[0].split('/')
  const isYarn1 = manager === 'yarn' && Boolean(version?.startsWith('1.'))
  const pkg = `${name}@latest`
  const [command, ...args] = manager === 'pnpm' || (manager === 'yarn' && !isYarn1)
    ? [manager, 'dlx', pkg]
    : manager === 'bun' ? ['bun', 'x', pkg] : ['npx', pkg]
  const result = spawnSync(command, args, { stdio: 'inherit' })
  if (result.error)
    throw new Error(`Error executing command: ${result.error.message}`)
  if (result.status !== 0) {
    const reason = result.signal ? `signal ${result.signal}` : `exit code ${result.status ?? 'unknown'}`
    throw new Error(`Error executing command: ${reason}`)
  }
}

export function composeUniArgs(command: BuildPhase, platform: string, options: string[]) {
  const target = resolveUniPlatform(platform)
  return [command, '-p', target.platform, ...target.args, ...options]
}

/**
 * 生成用于日志回显的命令字符串，含空格的参数加引号；执行时不使用这个字符串
 */
export function formatCommand(cliPath: string, args: string[]): string {
  const display = [cliPath]
  for (let i = 0; i < args.length; i++) {
    const arg = args[i]
    const [name] = arg.split('=', 1)
    if (SENSITIVE_OPTION_PATTERN.test(name)) {
      if (arg === name) {
        display.push(name)
        const next = args[i + 1]
        if (next !== undefined && !next.startsWith('-')) {
          display.push('***')
          i++
        }
      }
      else {
        display.push(`${name}=***`)
      }
    }
    else {
      display.push(arg)
    }
  }
  return display
    .map(arg => (!arg || /\s/.test(arg) ? `"${arg}"` : arg))
    .join(' ')
}

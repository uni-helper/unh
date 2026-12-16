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

/** 按输出块处理跨行提示，首次就绪后继续转发日志。 */
export function executeUniCommandOnDev(args: string[], onOutputDir: (dir: string) => void): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn('uni', args, uniOptions('pipe'))
    const { stdout, stderr } = child
    stdout.on('data', (data) => {
      const output = data.toString()
      if (output.includes(TERMINAL_DEV_FLAG))
        resolve()
      if (!TERMINAL_SKIP_OUTPUTS.some(skip => output.includes(skip)))
        process.stdout.write(formatUniDevOutput(output, onOutputDir))
    })
    stderr.on('data', data => process.stderr.write(data.toString()))
    child.on('error', reject)
    stdout.on('error', reject)
    stderr.on('error', reject)
  })
}

export function executeUniCommandOnBuild(args: string[]) {
  sync('uni', args, uniOptions('inherit'))
}

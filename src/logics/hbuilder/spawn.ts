import type { Buffer } from 'node:buffer'
import process from 'node:process'
import { StringDecoder } from 'node:string_decoder'
import { spawn } from 'cross-spawn'
import { createHBuilderDevOutputProcessor } from '../terminal'
import { createLineProcessor } from './output'

interface SpawnOptions {
  cwd: string
  /** 项目导入和状态查询需要读取输出，其余命令实时转发。 */
  quiet?: boolean
  dev?: boolean
  onLine?: (line: string, stream: 'stdout' | 'stderr') => void
  signal?: AbortSignal
}

interface SpawnResult {
  code: number | null
  signal: NodeJS.Signals | null
  error?: Error
  stdout: string
  stderr: string
}

export function spawnHBuilder(cliPath: string, args: string[], options: SpawnOptions): Promise<SpawnResult> {
  return new Promise((resolve) => {
    const child = spawn(cliPath, args, {
      cwd: options.cwd,
      stdio: 'pipe',
      env: process.env,
    })
    const captured = { stdout: '', stderr: '' }

    function forward(stream: 'stdout' | 'stderr') {
      const decoder = new StringDecoder('utf8')
      const format = options.dev && stream === 'stdout'
      const processor = format
        ? createHBuilderDevOutputProcessor(line => options.onLine?.(line, stream))
        : createLineProcessor((_, line) => {
            options.onLine?.(line, stream)
            return null
          })

      function write(text: string) {
        if (options.quiet) {
          captured[stream] += text
          return
        }
        const formatted = processor.process(text)
        const output = format ? formatted : text
        if (output)
          process[stream].write(output)
      }

      child[stream]?.on('data', (chunk: Buffer) => write(decoder.write(chunk)))
      return () => {
        write(decoder.end())
        const rest = processor.flush()
        if (rest)
          process[stream].write(rest)
      }
    }

    const flushStdout = forward('stdout')
    const flushStderr = forward('stderr')
    const stop = () => child.kill()
    if (options.signal?.aborted) {
      stop()
    }
    else {
      options.signal?.addEventListener('abort', stop, { once: true })
    }

    let finished = false
    function finish(code: number | null, signal: NodeJS.Signals | null, error?: Error) {
      if (finished)
        return
      finished = true
      options.signal?.removeEventListener('abort', stop)
      flushStdout()
      flushStderr()
      resolve({ ...captured, code, signal, error })
    }

    child.once('error', error => finish(null, null, error))
    child.once('close', finish)
  })
}

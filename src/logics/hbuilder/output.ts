import { stripVTControlCharacters } from 'node:util'
import { normalize } from 'pathe'
import { getOption } from './args'

export const HBUILDER_LOG_PREFIX = /^\d{1,2}:\d{2}:\d{2}(?:\.\d{1,3})? /
export const HBUILDER_READY_PATTERN = /^\s*ready in (\d+(?:\.\d+)?\s*(?:ms|s)\.?)\s*$/

/** stdout 和 stderr 各自保留未完成的行，退出时再处理末尾无换行的内容。 */
export function createLineProcessor(
  processLine: (raw: string, plain: string) => string | null,
  stripPrefix = true,
) {
  let pending = ''

  function consume(raw: string): string {
    const line = raw.replace(/\r$/, '')
    const stripped = stripVTControlCharacters(line)
    const plain = stripPrefix ? stripped.replace(HBUILDER_LOG_PREFIX, '') : stripped
    const output = processLine(line, plain)
    if (output === null)
      return ''
    return output.endsWith('\n') ? output : `${output}\n`
  }

  return {
    process(chunk: string): string {
      const lines = (pending + chunk).split('\n')
      pending = lines.pop() ?? ''
      return lines.map(consume).join('')
    },
    flush(): string {
      const rest = pending
      pending = ''
      return rest ? consume(rest) : ''
    },
  }
}

// HBuilder V 5.39 的部分错误仍返回退出码 0，错误信息优先于成功提示。
const FAILURE_PATTERNS = [
  /^(?:\[?error\b|fatal\b|错误[：:]|失败|(?:项目|路径).*不存在|未检测到.*开发者工具)/i,
  /(?:导入|编译|构建|发行|打包|生成|发布|上传|运行|启动|登录|执行|安装|校验)失败/,
  /请先(?:导入|登录)|未登录|无法导入|不支持的项目/,
  /(?:project|path).*(?:not found|does not exist)|\b(?:build|publish|upload|compilation) failed\b/i,
  /"(?:success|succ)"\s*:\s*false/i,
]

export function isFailureLine(line: string): boolean {
  const message = line.trim()
  return FAILURE_PATTERNS.some(pattern => pattern.test(message))
}

export function isCompileSuccess(line: string): boolean {
  return /^(?:项目 .+? )?编译成功[。！!]?$/.test(line.trim()) || /^compiled successfully\b/i.test(line.trim())
}

export function isPublishSuccess(line: string): boolean {
  return isCompileSuccess(line)
    || /(?:发行|打包|构建|发布)(?:成功|完成)|(?:资源|产物)已?(?:生成|导出)(?:成功|完毕)/.test(line)
    || /\b(?:build|publish) (?:succeeded|successful|complete)\b|"(?:success|succ)"\s*:\s*true/i.test(line)
}

export function isUploadSuccess(line: string): boolean {
  return /上传(?:代码|文件)?(?:成功|完成)|\bupload (?:succeeded|successful|complete)\b/i.test(line)
}

/** 只接受当前项目、平台和指定设备的运行实例，忽略历史会话。 */
export function matchesLaunchStatus(output: string, projectPath: string, args: string[]): boolean {
  const json = stripVTControlCharacters(output).replace(HBUILDER_LOG_PREFIX, '').trim()
  try {
    const status = JSON.parse(json)
    return status.success === true && typeof status.path === 'string' && normalize(status.path) === normalize(projectPath) && Array.isArray(status.running)
      && status.running.some((item: Record<string, unknown>) => {
        if (item.platform !== args[1])
          return false
        return ['deviceId', 'iosTarget', 'browser'].every((key) => {
          const expected = getOption(args, key)
          return !expected || (key === 'browser' && !item.browser) || item[key] === expected
        })
      })
  }
  catch {
    return false
  }
}

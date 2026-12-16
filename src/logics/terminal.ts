import { stripVTControlCharacters } from 'node:util'
import { bold, cyan, gray, green } from 'kolorist'
import { getPackageInfoSync } from 'local-pkg'
import { HBUILDER_SKIP_OUTPUTS } from '../constants/terminal'
import { formatTime12Hour } from '../utils/date'
import { openMPDevtools } from './devtools'

function formatDevOutputBlock(
  version: string | undefined,
  devtools: string,
  outputDir: string,
  readyTime: string,
) {
  const title = version ? cyan(`uni v${version}`) : cyan('uni')
  return `
  ${title} ${green('dev output directory:')}

  ${bold(green('➜'))} ${bold(`${devtools}:`)}  ${outputDir}

  ${cyan(`ready in ${readyTime}`)}

`
}

export const TERMINAL_OUTPUT_PROCESSORS = [
  {
    from: 'Watching for changes',
    to: () => `${gray(formatTime12Hour())} ${cyan(bold('[vite]'))} ${green('hmr update')}\n`,
  },
  {
    from: /运行方式：打开 (.+), 导入 (.+) 运行。\n.*ready in (.+)\n/,
    to: (match: RegExpMatchArray) => {
      const packageInfo = getPackageInfoSync('@dcloudio/vite-plugin-uni')
      const compilerVersion = packageInfo?.packageJson['uni-app'].compilerVersion
      const devtools = match[1]
      const outputDir = match[2]
      const readyTime = match[3]

      // 打开开发者工具
      openMPDevtools(stripVTControlCharacters(outputDir))

      return formatDevOutputBlock(compilerVersion, devtools, outputDir, readyTime)
    },
  },
] as const

/**
 * 应用输出处理规则
 */
export function applyOutputProcessors(output: string): string {
  let processedOutput = output

  for (const replaceRule of TERMINAL_OUTPUT_PROCESSORS) {
    const { from, to } = replaceRule

    // 处理正则表达式规则
    if (from instanceof RegExp) {
      const match = processedOutput.match(from)
      if (match) {
        processedOutput = to(match)
      }
    }
    // 处理字符串规则
    else if (typeof from === 'string' && processedOutput.includes(from)) {
      processedOutput = to()
    }
  }

  return processedOutput
}

const HBUILDER_LOG_PREFIX = /^\d{1,2}:\d{2}:\d{2}(?:\.\d{1,3})? /
const HBUILDER_VERSION_PATTERN = /^HBuilder Version: (.+)$/
const HBUILDER_RUN_PROMPT_PATTERN = /^运行方式：打开 (.+), 导入 (.+) 运行。$/
const HBUILDER_VITE_SERVER_PATTERN = /^\s*vite (v\S+) dev server running at:$/
const HBUILDER_VITE_URL_PATTERN = /^\s*[-*]\s+(Local|Network):\s+(\S+)$/
const HBUILDER_READY_PATTERN = /^\s*ready in (.+)$/

export interface HBuilderDevOutputProcessor {
  process: (chunk: string) => string
  flush: () => string
}

/**
 * HBuilder V 的 dev 输出处理：去掉每行的时间前缀、过滤编译提示，
 * 把 vite 启动信息与 ready in 重写成和 uni-app 一致的样式
 */
export function createHBuilderDevOutputProcessor(): HBuilderDevOutputProcessor {
  let pending = ''
  let version: string | undefined
  let devtools: string | undefined
  let outputDir: string | undefined

  function processLine(rawLine: string): string | null {
    const line = rawLine.replace(/\r$/, '').replace(HBUILDER_LOG_PREFIX, '')
    const plain = stripVTControlCharacters(line)

    const versionMatch = plain.match(HBUILDER_VERSION_PATTERN)
    if (versionMatch) {
      version = versionMatch[1].trim()
      return null
    }

    const runPromptMatch = plain.match(HBUILDER_RUN_PROMPT_PATTERN)
    if (runPromptMatch) {
      devtools = runPromptMatch[1]
      outputDir = runPromptMatch[2]
      return null
    }

    if (HBUILDER_SKIP_OUTPUTS.some(skip => plain.includes(skip))) {
      return null
    }

    if (plain.includes('Watching for changes')) {
      return `${gray(formatTime12Hour())} ${cyan(bold('[vite]'))} ${green('hmr update')}`
    }

    const viteServerMatch = plain.match(HBUILDER_VITE_SERVER_PATTERN)
    if (viteServerMatch) {
      return `\n  ${cyan(`vite ${viteServerMatch[1]}`)} ${green('dev server running at:')}`
    }

    const viteUrlMatch = plain.match(HBUILDER_VITE_URL_PATTERN)
    if (viteUrlMatch) {
      const [, label, url] = viteUrlMatch
      const gap = label === 'Local' ? '   ' : ' '
      return `  ${green('➜')}  ${bold(label)}:${gap}${cyan(url)}`
    }

    const readyMatch = plain.match(HBUILDER_READY_PATTERN)
    if (readyMatch) {
      const readyTime = readyMatch[1].trim()
      if (devtools && outputDir) {
        return formatDevOutputBlock(version, devtools, outputDir, readyTime)
      }
      return `\n  ${cyan(`ready in ${readyTime}`)}\n\n`
    }

    return line
  }

  function formatLine(processed: string): string {
    return processed.endsWith('\n') ? processed : `${processed}\n`
  }

  return {
    process(chunk) {
      pending += chunk
      const lines = pending.split('\n')
      pending = lines.pop() ?? ''
      let output = ''
      for (const line of lines) {
        const processed = processLine(line)
        if (processed !== null) {
          output += formatLine(processed)
        }
      }
      return output
    },
    flush() {
      if (!pending) {
        return ''
      }
      const processed = processLine(pending)
      pending = ''
      return processed === null ? '' : formatLine(processed)
    },
  }
}

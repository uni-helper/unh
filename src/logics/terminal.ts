import { stripVTControlCharacters } from 'node:util'
import { bold, cyan, gray, green } from 'kolorist'
import { getPackageInfoSync } from 'local-pkg'
import { HBUILDER_SKIP_OUTPUTS } from '../constants/terminal'
import { formatTime12Hour } from '../utils/date'
import { createLineProcessor, HBUILDER_LOG_PREFIX, HBUILDER_READY_PATTERN } from './hbuilder/output'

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

function formatHmrUpdate(): string {
  return `${gray(formatTime12Hour())} ${cyan(bold('[vite]'))} ${green('hmr update')}\n`
}

export function formatUniDevOutput(output: string, onOutputDir: (dir: string) => void): string {
  if (output.includes('Watching for changes'))
    return formatHmrUpdate()

  const match = output.match(/运行方式：打开 (.+), 导入 (.+) 运行。\n.*ready in (.+)\n/)
  if (!match)
    return output

  const [, devtools, outputDir, readyTime] = match
  const packageInfo = getPackageInfoSync('@dcloudio/vite-plugin-uni')
  const version = packageInfo?.packageJson['uni-app']?.compilerVersion
  onOutputDir(stripVTControlCharacters(outputDir))
  return formatDevOutputBlock(version, devtools, outputDir, readyTime)
}

const HBUILDER_VERSION_PATTERN = /^HBuilder Version: (.+)$/
const HBUILDER_RUN_PROMPT_PATTERN = /^运行方式：打开 (.+), 导入 (.+) 运行。$/
const HBUILDER_VITE_SERVER_PATTERN = /^\s*vite (v\S+) dev server running at:$/
const HBUILDER_VITE_URL_PATTERN = /^\s*[-*]\s+(Local|Network):\s+(\S+)$/

/**
 * HBuilder CLI（HBuilder V / HBuilder X）的 dev 输出处理：去掉每行的时间前缀、过滤编译提示，
 * 把 vite 启动信息与 ready in 重写成和 uni-app 一致的样式
 */
export function createHBuilderDevOutputProcessor(onLine?: (line: string) => void) {
  let version: string | undefined
  let devtools: string | undefined
  let outputDir: string | undefined

  return createLineProcessor((rawLine, plain) => {
    onLine?.(plain)
    const line = rawLine.replace(HBUILDER_LOG_PREFIX, '')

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
      return formatHmrUpdate()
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
  })
}

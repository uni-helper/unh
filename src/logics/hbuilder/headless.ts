import type { HBuilderXConfig } from '@/config/types'
import fs from 'node:fs'
import path from 'pathe'
import { isLinux } from 'std-env'
import { logger } from '@/utils/log'

const GENERAL_SECTION = /^\[general\]$/i
const SECTION_HEADER = /^\[.*\]$/
const HEADLESS_KEY = /^HBUILDERX_CLI_HEADLESS\s*=/i
const HEADLESS_ENTRY = 'HBUILDERX_CLI_HEADLESS=true'

function getEol(content: string): string {
  return content.includes('\r\n') ? '\r\n' : '\n'
}

function getSectionRange(lines: string[], sectionIndex: number): [number, number] {
  let sectionEnd = lines.length
  for (let i = sectionIndex + 1; i < lines.length; i++) {
    if (SECTION_HEADER.test(lines[i].trim())) {
      sectionEnd = i
      break
    }
  }
  return [sectionIndex, sectionEnd]
}

function setHeadlessOption(content: string): string {
  const eol = getEol(content)
  const lines = content.split(/\r?\n/)
  const sectionIndex = lines.findIndex(line => GENERAL_SECTION.test(line.trim()))
  if (sectionIndex < 0) {
    const body = content.trimEnd()
    return `${body ? `${body}${eol}${eol}` : ''}[General]${eol}${HEADLESS_ENTRY}${eol}`
  }

  const [, sectionEnd] = getSectionRange(lines, sectionIndex)
  for (let i = sectionIndex + 1; i < sectionEnd; i++) {
    if (HEADLESS_KEY.test(lines[i].trim())) {
      if (lines[i].trim() === HEADLESS_ENTRY)
        return content
      lines[i] = HEADLESS_ENTRY
      return lines.join(eol)
    }
  }

  lines.splice(sectionIndex + 1, 0, HEADLESS_ENTRY)
  return lines.join(eol)
}

function removeHeadlessOption(content: string): string | undefined {
  const eol = getEol(content)
  const lines = content.split(/\r?\n/)
  const sectionIndex = lines.findIndex(line => GENERAL_SECTION.test(line.trim()))
  if (sectionIndex < 0)
    return content

  const [, sectionEnd] = getSectionRange(lines, sectionIndex)
  const remaining = lines.filter((line, index) =>
    index <= sectionIndex || index >= sectionEnd || !HEADLESS_KEY.test(line.trim()),
  )
  if (remaining.length === lines.length)
    return content

  const newSectionIndex = remaining.findIndex(line => GENERAL_SECTION.test(line.trim()))
  if (newSectionIndex >= 0) {
    const [, newSectionEnd] = getSectionRange(remaining, newSectionIndex)
    const hasContent = remaining
      .slice(newSectionIndex + 1, newSectionEnd)
      .some(line => line.trim() !== '')
    // General 段只剩空行时一并移除，避免留下空段
    if (!hasContent)
      remaining.splice(newSectionIndex, newSectionEnd - newSectionIndex)
  }

  while (remaining.length > 0 && remaining[remaining.length - 1].trim() === '')
    remaining.pop()
  if (remaining.length === 0)
    return undefined
  return `${remaining.join(eol)}${eol}`
}

function readStartupIni(iniPath: string): string | undefined {
  if (!fs.existsSync(iniPath))
    return undefined
  try {
    return fs.readFileSync(iniPath, 'utf8')
  }
  catch (error) {
    throw new Error(`读取 HBuilder X 无头模式配置失败：${iniPath}（${error instanceof Error ? error.message : String(error)}）`)
  }
}

function enableHeadless(iniPath: string): boolean {
  const content = readStartupIni(iniPath) ?? ''
  const updated = setHeadlessOption(content)
  if (updated === content)
    return false
  try {
    fs.writeFileSync(iniPath, updated, 'utf8')
  }
  catch (error) {
    throw new Error(`写入 HBuilder X 无头模式配置失败：${iniPath}（${error instanceof Error ? error.message : String(error)}）`)
  }
  logger.info(`已写入 HBuilder X 无头模式配置：${iniPath}，正在运行的 HBuilder X 需重启后生效`)
  return true
}

function disableHeadless(iniPath: string): boolean {
  const content = readStartupIni(iniPath)
  if (content === undefined)
    return false
  const updated = removeHeadlessOption(content)
  if (updated === content)
    return false
  if (updated === undefined) {
    try {
      fs.unlinkSync(iniPath)
    }
    catch (error) {
      throw new Error(`删除 HBuilder X 无头模式配置失败：${iniPath}（${error instanceof Error ? error.message : String(error)}）`)
    }
  }
  else {
    try {
      fs.writeFileSync(iniPath, updated, 'utf8')
    }
    catch (error) {
      throw new Error(`写入 HBuilder X 无头模式配置失败：${iniPath}（${error instanceof Error ? error.message : String(error)}）`)
    }
  }
  logger.info(`已移除 HBuilder X 无头模式配置：${iniPath}，重启 HBuilder X 后恢复 UI 模式`)
  return true
}

/**
 * 按配置开启或关闭 HBuilder X 无头模式
 * - `true`：在 CLI 同目录写入或更新 `startup.ini` 中的 `HBUILDERX_CLI_HEADLESS=true`
 * - `false`：从 `startup.ini` 中移除该项，文件没有其他内容时删除该文件
 *
 * 未配置或 Linux 下不做任何处理，返回是否改动了文件
 */
export function ensureHBuilderHeadless(cliPath: string, hbuilder?: HBuilderXConfig): boolean {
  const headless = hbuilder?.headless
  if (isLinux || (headless !== true && headless !== false))
    return false
  const iniPath = path.join(path.dirname(cliPath), 'startup.ini')
  return headless ? enableHeadless(iniPath) : disableHeadless(iniPath)
}

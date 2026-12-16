import type { JsonuDocument } from '@uni-helper/jsonu'
import fs from 'node:fs'
import process from 'node:process'
import { COMMON, parse } from '@uni-helper/jsonu'
import path from 'pathe'
import { UNI_APP_X_PLATFORMS } from './hbuilder/platform'

type ProjectType = 'uni-app' | 'vapor' | 'vdom'
type Target = typeof UNI_APP_X_PLATFORMS[number]

interface ProjectInfo {
  type: ProjectType
  vaporPlatforms: readonly Target[]
}

/** 优先直接交给 jsonu。兼容旧项目尾逗号时，保留字符串和所有条件编译指令。 */
function parseManifest(content: string): JsonuDocument {
  try {
    return parse(content)
  }
  catch (error) {
    if (!(error instanceof SyntaxError))
      throw error
  }
  const tokens = /"(?:[^"\\]|\\.)*"|\/\/[^\r\n]*|\/\*[\s\S]*?\*\/|\S/g
  let result = ''
  let start = 0
  let comma = -1
  for (const { 0: token, index } of content.matchAll(tokens)) {
    if (token.startsWith('/')) {
      continue
    }
    if ((token === '}' || token === ']') && comma >= 0) {
      result += content.slice(start, comma)
      start = comma + 1
    }
    comma = token === ',' ? index : -1
  }
  return parse(result + content.slice(start))
}

function evaluateProject(doc: JsonuDocument, platform: string): ProjectType {
  const target = platform.toUpperCase()
  const defines = ['VUE3', 'UNI-APP-X']
  if (target === 'H5')
    defines.push('WEB')
  if (target.startsWith('APP-'))
    defines.push('APP')
  if (target.startsWith('MP-'))
    defines.push('MP')

  const manifest = doc.evaluate<{ 'uni-app-x'?: { vapor?: boolean } }>(target, defines)
  if (!manifest || typeof manifest !== 'object' || !Object.hasOwn(manifest, 'uni-app-x')) {
    return 'uni-app'
  }
  return manifest['uni-app-x']?.vapor === true ? 'vapor' : 'vdom'
}

// 在命令解析之前识别所有目标。平台清单和执行命令使用同一套条件编译结果。
export function inspectProject(projectPath = process.cwd()): ProjectInfo {
  try {
    const content = fs.readFileSync(path.join(projectPath, 'manifest.json'), 'utf8').replace(/^\uFEFF/, '')
    const doc = parseManifest(content)
    const common = evaluateProject(doc, COMMON)
    if (!content.includes('#if')) {
      return { type: common, vaporPlatforms: common === 'vapor' ? UNI_APP_X_PLATFORMS : [] }
    }

    let isX = common !== 'uni-app'
    const vaporPlatforms = UNI_APP_X_PLATFORMS.filter((platform) => {
      const type = evaluateProject(doc, platform)
      isX ||= type !== 'uni-app'
      return type === 'vapor'
    })
    return { type: vaporPlatforms.length ? 'vapor' : isX ? 'vdom' : 'uni-app', vaporPlatforms }
  }
  catch {
    return { type: 'uni-app', vaporPlatforms: [] }
  }
}

export function getProjectType(projectPath?: string, platform?: string): ProjectType {
  const { type, vaporPlatforms } = inspectProject(projectPath)
  if (!platform || type !== 'vapor')
    return type
  const target = ['web', 'h5:ssr'].includes(platform) ? 'h5' : platform
  // 不支持的平台交给 resolveHBuilderPlatform 提示，不回退到普通 uni 命令。
  const known = UNI_APP_X_PLATFORMS.find(name => name === target)
  return known && !vaporPlatforms.includes(known) ? 'vdom' : type
}

export function isUniAppXProject(projectPath?: string): boolean {
  return getProjectType(projectPath) !== 'uni-app'
}

export const VDOM_HINT = 'HBuilder V 仅支持 uni-app x 蒸汽模式。当前目标未启用蒸汽模式（VDOM），请使用 HBuilder X，或完成蒸汽模式迁移后在 manifest.json 中设置 "uni-app-x": { "vapor": true }。'

import fs from 'node:fs'
import process from 'node:process'
import path from 'pathe'

/** manifest.json 中标识 uni-app x 项目的字段 */
const UNI_APP_X_FIELD = 'uni-app-x'

/**
 * 判断项目是否为 uni-app x 项目。
 *
 * uni-app x 只支持根目录结构，HBuilder 以根目录 manifest.json 顶层的
 * `"uni-app-x"` 字段识别项目类型。文件不存在或无法识别时按 uni-app 处理。
 */
export function isUniAppXProject(projectPath?: string): boolean {
  const manifestPath = path.join(projectPath ?? process.cwd(), 'manifest.json')

  let content: string
  try {
    content = fs.readFileSync(manifestPath, 'utf8')
  }
  catch {
    return false
  }

  try {
    const manifest: unknown = JSON.parse(content)
    if (manifest === null || typeof manifest !== 'object' || Array.isArray(manifest)) {
      return false
    }
    return Object.hasOwn(manifest, UNI_APP_X_FIELD)
  }
  catch {
    // HBuilder 生成的 manifest 可能带注释，解析失败时退化为文本匹配
    return /"uni-app-x"\s*:/.test(content)
  }
}

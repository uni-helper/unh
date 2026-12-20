import fs from 'node:fs'
import path from 'node:path'

/** 部分 CLI 版本只打印输出目录。用入口文件的变化区分本次构建与残留产物。 */
export function watchBuildOutput(projectPath: string, platform: string): () => boolean {
  const root = path.join(projectPath, 'unpackage', 'dist', 'build')
  const entries = platform === 'h5' || platform === 'web'
    ? ['web/index.html', 'h5/index.html', 'web/server/entry-server.js']
    : platform === 'mp-weixin'
      ? ['mp-weixin/app.json']
      : [`${platform}/app-service.js`, `.${platform}/app-service.js`]

  function snapshot(file: string) {
    try {
      const stat = fs.statSync(path.join(root, file), { throwIfNoEntry: false })
      return stat?.isFile() && stat.size > 0 ? stat.mtimeMs : undefined
    }
    catch {
      return undefined
    }
  }

  const before = entries.map(snapshot)
  return () => entries.some((file, i) => {
    const current = snapshot(file)
    return current !== undefined && current !== before[i]
  })
}

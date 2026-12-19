import type { UniHelperConfig } from '@/config/types'
import fs from 'node:fs'
import nodePath from 'node:path'
import process from 'node:process'

function assertProjectDirectory(projectPath: string, key: 'path' | 'relativePath'): string {
  let isDirectory = false
  try {
    isDirectory = fs.statSync(projectPath, { throwIfNoEntry: false })?.isDirectory() ?? false
  }
  catch {
    isDirectory = false
  }
  if (!isDirectory) {
    throw new Error(`未找到 uni-app x 项目目录：${projectPath}（来自配置 uniappx.${key}），请检查路径是否正确`)
  }
  return projectPath
}

/**
 * 解析 uni-app x 项目目录
 *
 * 未配置或 `uniappx` 不是对象时使用当前工作目录；同时配置时 `path` 优先于 `relativePath`。
 */
export function resolveUniAppXProjectPath(
  config?: UniHelperConfig['uniappx'],
  cwd = process.cwd(),
): string {
  if (!config || typeof config !== 'object')
    return cwd
  const { path: projectPath, relativePath } = config

  if (projectPath) {
    if (!nodePath.isAbsolute(projectPath))
      throw new Error(`uniappx.path 需要填写绝对路径，相对路径请使用 uniappx.relativePath：${projectPath}`)
    return assertProjectDirectory(nodePath.resolve(projectPath), 'path')
  }

  if (relativePath) {
    if (nodePath.isAbsolute(relativePath))
      throw new Error(`uniappx.relativePath 需要填写相对当前工作目录的路径，绝对路径请使用 uniappx.path：${relativePath}`)
    return assertProjectDirectory(nodePath.resolve(cwd, relativePath), 'relativePath')
  }

  return cwd
}

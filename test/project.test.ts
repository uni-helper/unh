import fs from 'node:fs'
import os from 'node:os'
import path from 'pathe'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { isUniAppXProject } from '../src/logics/project'

describe('isUniAppXProject', () => {
  let dir: string

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'unh-project-'))
  })

  afterEach(() => {
    fs.rmSync(dir, { recursive: true, force: true })
  })

  function writeManifest(content: string) {
    fs.writeFileSync(path.join(dir, 'manifest.json'), content)
  }

  it('根目录 manifest.json 含 uni-app-x 字段时识别为 uni-app x 项目', () => {
    writeManifest(JSON.stringify({ 'name': 'demo', 'uni-app-x': {} }))

    expect(isUniAppXProject(dir)).toBe(true)
  })

  it('普通 uni-app manifest 不算 uni-app x 项目', () => {
    writeManifest(JSON.stringify({ 'name': 'demo', 'app-plus': {} }))

    expect(isUniAppXProject(dir)).toBe(false)
  })

  it('manifest.json 不存在时不算 uni-app x 项目', () => {
    expect(isUniAppXProject(dir)).toBe(false)
  })

  it('manifest.json 无法解析且不含 uni-app-x 键时不算 uni-app x 项目', () => {
    writeManifest('{ invalid')

    expect(isUniAppXProject(dir)).toBe(false)
  })

  it('嵌套的 uni-app-x 字段不算项目标记', () => {
    writeManifest(JSON.stringify({ name: 'demo', nested: { 'uni-app-x': {} } }))

    expect(isUniAppXProject(dir)).toBe(false)
  })

  it('manifest.json 带注释时通过文本回退识别', () => {
    writeManifest(`{
      // 注释
      "name": "demo",
      "uni-app-x": {},
    }`)

    expect(isUniAppXProject(dir)).toBe(true)
  })
})

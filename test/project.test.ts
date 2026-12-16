import fs from 'node:fs'
import os from 'node:os'
import path from 'pathe'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { getProjectType, inspectProject } from '../src/logics/project'

describe('inspectProject', () => {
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

    expect(inspectProject(dir).type).toBe('vdom')
  })

  it('普通 uni-app manifest 不算 uni-app x 项目', () => {
    writeManifest(JSON.stringify({ 'name': 'demo', 'app-plus': {} }))

    expect(inspectProject(dir).type).toBe('uni-app')
  })

  it('manifest.json 不存在时不算 uni-app x 项目', () => {
    expect(inspectProject(dir).type).toBe('uni-app')
  })

  it('manifest.json 无法解析且不含 uni-app-x 键时不算 uni-app x 项目', () => {
    writeManifest('{ invalid')

    expect(inspectProject(dir).type).toBe('uni-app')
  })

  it('嵌套的 uni-app-x 字段不算项目标记', () => {
    writeManifest(JSON.stringify({ name: 'demo', nested: { 'uni-app-x': {} } }))

    expect(inspectProject(dir).type).toBe('uni-app')
  })

  it('用 jsonu 识别带注释和尾逗号的 manifest.json', () => {
    writeManifest(`{
      // 注释
      "name": "demo",
      "uni-app-x": {},
    }`)

    expect(inspectProject(dir).type).toBe('vdom')
  })

  it.each([
    '{\n// "uni-app-x": {},\n"name":"demo"\n}',
    '{"nested": {"uni-app-x":{}}, /* 注释 */}',
    '{"desc":"\\"uni-app-x\\":{}",}',
    '{"uni-app-x":{}, invalid}',
    '[{"uni-app-x":{}}]',
  ])('不把注释、嵌套字段或无效文档当成项目标记 (%s)', (text) => {
    writeManifest(text)
    expect(inspectProject(dir).type).toBe('uni-app')
  })

  it('允许 BOM、字符串内的注释字符、连续多层尾逗号和块注释', () => {
    writeManifest('\uFEFF{"name":"https://demo/,}", "items":[1,/* 注释 */], "uni-app-x":{"vapor":true,},}')
    expect(inspectProject(dir).type).toBe('vapor')
  })

  it.each(['{}', '{"vapor":false}', '{"vapor":"true"}'])('未显式启用蒸汽模式时保留 VDOM 项目身份 (%s)', (config) => {
    writeManifest(`{"uni-app-x":${config}}`)
    expect(inspectProject(dir)).toEqual({ type: 'vdom', vaporPlatforms: [] })
  })

  it('用 jsonu 按目标平台和宏裁剪条件编译配置', () => {
    writeManifest(`{
      "uni-app-x": {
        // #ifdef (APP && APP-IOS) || (WEB && VUE3) || MP-WEIXIN
        "vapor": true,
        // #else
        "vapor": false
        // #endif
      }
    }`)
    const project = inspectProject(dir)
    expect(project.type).toBe('vapor')
    for (const platform of ['h5', 'h5:ssr', 'web', 'app-ios', 'mp-weixin'])
      expect(getProjectType(project, platform)).toBe('vapor')
    expect(getProjectType(project, 'app-android')).toBe('vdom')
  })
})

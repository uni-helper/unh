import fs from 'node:fs'
import os from 'node:os'
import path from 'pathe'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { resolveUniAppXProjectPath } from '../src/logics/project'

describe('resolveUniAppXProjectPath', () => {
  let dir: string

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'unh-project-path-'))
  })

  afterEach(() => {
    fs.rmSync(dir, { recursive: true, force: true })
  })

  it('未配置或配置为非对象时使用当前工作目录', () => {
    expect(resolveUniAppXProjectPath(undefined, dir)).toBe(dir)
    expect(resolveUniAppXProjectPath(false, dir)).toBe(dir)
    expect(resolveUniAppXProjectPath(true, dir)).toBe(dir)
    expect(resolveUniAppXProjectPath({}, dir)).toBe(dir)
  })

  it('path 使用配置的绝对路径', () => {
    const projectDir = path.join(dir, 'app')
    fs.mkdirSync(projectDir)
    expect(resolveUniAppXProjectPath({ path: projectDir }, dir)).toBe(projectDir)
  })

  it('relativePath 相对当前工作目录拼接', () => {
    const projectDir = path.join(dir, 'src')
    fs.mkdirSync(projectDir)
    expect(resolveUniAppXProjectPath({ relativePath: 'src' }, dir)).toBe(projectDir)
  })

  it('path 要求绝对路径，relativePath 要求相对路径', () => {
    fs.mkdirSync(path.join(dir, 'src'))
    expect(() => resolveUniAppXProjectPath({ path: 'src' }, dir)).toThrow('需要填写绝对路径')
    expect(() => resolveUniAppXProjectPath({ relativePath: path.join(dir, 'src') }, dir)).toThrow('需要填写相对当前工作目录的路径')
  })

  it('同时配置时 path 优先', () => {
    expect(resolveUniAppXProjectPath({ path: dir, relativePath: 'src' }, dir)).toBe(dir)
    fs.mkdirSync(path.join(dir, 'src'))
    expect(() => resolveUniAppXProjectPath({ path: path.join(dir, 'missing'), relativePath: 'src' }, dir)).toThrow('来自配置 uniappx.path')
  })

  it('配置的目录不存在或不是目录时报错', () => {
    const file = path.join(dir, 'file')
    fs.writeFileSync(file, '')
    expect(() => resolveUniAppXProjectPath({ relativePath: 'missing' }, dir)).toThrow('来自配置 uniappx.relativePath')
    expect(() => resolveUniAppXProjectPath({ path: path.join(dir, 'missing') }, dir)).toThrow('来自配置 uniappx.path')
    expect(() => resolveUniAppXProjectPath({ relativePath: 'file' }, dir)).toThrow('未找到 uni-app x 项目目录')
  })
})

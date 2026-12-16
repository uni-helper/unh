import fs from 'node:fs'
import nodePath from 'node:path'
import process from 'node:process'
import { isMacOS, isWindows } from 'std-env'

/**
 * HBuilder V CLI 自动探测浏览器的位置，顺序与 HBuilder V 的优先级一致
 */
function getHBuilderBrowserCandidates(): Array<{ browser: string, path: string }> {
  if (isMacOS) {
    return [
      { browser: 'Chrome', path: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' },
      { browser: 'Edge', path: '/Applications/Microsoft Edge.app' },
      { browser: 'Firefox', path: '/Applications/Firefox.app' },
      { browser: 'Safari', path: '/Applications/Safari.app' },
    ]
  }

  if (isWindows) {
    const programFiles = process.env.PROGRAMFILES || 'C:\\Program Files'
    const programFilesX86 = process.env['PROGRAMFILES(X86)'] || 'C:\\Program Files (x86)'
    const localAppData = process.env.LOCALAPPDATA
    const candidates = [
      { browser: 'Chrome', path: nodePath.win32.join(programFiles, 'Google', 'Chrome', 'Application', 'chrome.exe') },
      { browser: 'Chrome', path: nodePath.win32.join(programFilesX86, 'Google', 'Chrome', 'Application', 'chrome.exe') },
      { browser: 'Edge', path: nodePath.win32.join(programFiles, 'Microsoft', 'Edge', 'Application', 'msedge.exe') },
      { browser: 'Edge', path: nodePath.win32.join(programFilesX86, 'Microsoft', 'Edge', 'Application', 'msedge.exe') },
      { browser: 'Firefox', path: nodePath.win32.join(programFiles, 'Mozilla Firefox', 'firefox.exe') },
    ]
    if (localAppData) {
      candidates.unshift({ browser: 'Chrome', path: nodePath.win32.join(localAppData, 'Google', 'Chrome', 'Application', 'chrome.exe') })
    }
    return candidates
  }

  return []
}

/**
 * 解析 HBuilder V 可用的默认浏览器
 *
 * HBuilder V CLI 模式不支持内置浏览器，未传 --browser 时会回退到 Chrome，
 * 没装 Chrome 就会提示未检测到浏览器。这里按 HBuilder V 能识别的浏览器自动挑一个，
 * 避免必须安装 Chrome 或手动配置 browsers.config.Chrome.path。
 */
export function resolveDefaultHBuilderBrowser(): string | undefined {
  return getHBuilderBrowserCandidates().find(candidate => fs.existsSync(candidate.path))?.browser
}

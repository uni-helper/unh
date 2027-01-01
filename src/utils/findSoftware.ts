import { Buffer } from 'node:buffer'
import { spawnSync } from 'cross-spawn'
import { basename, dirname } from 'pathe'

// Windows 注册表路径常量（覆盖当前用户与系统级 64/32 位安装）
const WINDOWS_UNINSTALL_REGISTRY_PATHS = [
  'HKCU:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*',
  'HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*',
  'HKLM:\\SOFTWARE\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*',
] as const

const APP_COMPAT_FLAGS_REGISTRY_PATH = 'HKEY_CURRENT_USER\\Software\\Microsoft\\Windows NT\\CurrentVersion\\AppCompatFlags\\Compatibility Assistant\\Store'

export function findSoftwareInstallLocation(appName: string): string | null {
  return findInUninstallRegistry(appName) ?? findInAppCompatFlags(appName)
}

function decodeOutput(stdout: Buffer | null): string {
  if (!stdout)
    return ''
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(stdout)
  }
  catch {
    return new TextDecoder('gbk').decode(stdout)
  }
}

// 查询失败或超时视为未命中，继续尝试其他来源。
function queryRegistry(command: string, args: string[]): string {
  try {
    const { status, stdout } = spawnSync(command, args, {
      stdio: ['ignore', 'pipe', 'ignore'],
      windowsHide: true,
      timeout: 5000,
    })
    return status === 0 ? decodeOutput(stdout) : ''
  }
  catch {
    return ''
  }
}

/** 同时查找当前用户和系统级 64/32 位卸载信息，优先取安装目录。 */
function findInUninstallRegistry(appName: string): string | null {
  const paths = WINDOWS_UNINSTALL_REGISTRY_PATHS.map(path => `"${path}"`).join(', ')
  const psScript = `
    [Console]::OutputEncoding = [System.Text.Encoding]::UTF8
    $paths = @(${paths})
    $target = "*${appName}*"

    foreach ($path in $paths) {
      Get-ItemProperty $path -ErrorAction SilentlyContinue | Where-Object { $_.DisplayName -like $target } | ForEach-Object {
        if ($_.InstallLocation) {
          Write-Output "INSTALL_LOCATION|$($_.InstallLocation)"
          exit
        }
        if ($_.DisplayIcon) {
          Write-Output "DISPLAY_ICON|$($_.DisplayIcon)"
          exit
        }
      }
    }
  `

  const encodedCommand = Buffer.from(psScript, 'utf16le').toString('base64')
  const output = queryRegistry('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', encodedCommand])
  const [source, rawPath] = output.split('|', 2)
  const path = rawPath?.replace(/"/g, '').trim()
  if (!path)
    return null
  if (source === 'INSTALL_LOCATION')
    return path
  if (source === 'DISPLAY_ICON') {
    // DisplayIcon 可能包含图标索引，例如 "C:\Program Files\App\app.exe",0。
    const exe = path.split(',')[0].trim()
    return exe ? dirname(exe) : null
  }
  return null
}

// 兼容性助手查找方式参考 https://github.com/uni-helper/hbuilderx-cli/blob/9e39cbf2f1986ee1f2a3f105b927ec4ee6cf7112/src/utils.ts#L5-L24
function findInAppCompatFlags(appName: string): string | null {
  const exe = `${appName}.exe`
  const output = queryRegistry('reg', ['query', APP_COMPAT_FLAGS_REGISTRY_PATH, '/f', exe])
  for (const line of output.split(/\r?\n/)) {
    const start = line.search(/[a-z]:\\/i)
    const end = line.lastIndexOf('REG_BINARY')
    if (start < 0 || start >= end)
      continue
    const path = line.slice(start, end).trim().replace(/"$/, '')
    if (basename(path).toLowerCase() === exe.toLowerCase())
      return dirname(path)
  }
  return null
}

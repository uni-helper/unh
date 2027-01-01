import type { UniHelperConfig } from '@/config'
import fs from 'node:fs'
import process from 'node:process'
import { config } from 'dotenv'
import { expand } from 'dotenv-expand'
import { bold, red } from 'kolorist'
import path from 'pathe'

type EnvConfig = NonNullable<UniHelperConfig['env']>

function isFile(file: string): boolean {
  try {
    return fs.statSync(file, { throwIfNoEntry: false })?.isFile() ?? false
  }
  catch {
    return false
  }
}

function generateEnvTypes(file: string, env: Record<string, string>) {
  const fields = Object.keys(env).map((key) => {
    const name = /^[$a-z_][\w$]*$/i.test(key) ? key : JSON.stringify(key)
    return `  /** 环境变量 */\n  readonly ${name}: string;`
  })
  const lines = ['/// <reference types="vite/client" />', 'interface ImportMetaEnv {', ...fields, '}', '']
  const dir = path.dirname(file)
  if (!fs.existsSync(dir))
    fs.mkdirSync(dir, { recursive: true })
  fs.writeFileSync(file, lines.join('\n'))
}

export function loadEnv(platform: string, mode: string, envConfig: EnvConfig) {
  if (mode === 'local')
    throw new Error(`"${bold(red('Local'))}" cannot be used as a mode.`)

  const {
    root = '',
    usePlatformDir = false,
    prefixes = ['VITE_', 'UNI_'],
    intoProcess = true,
    dts = 'uni-env.d.ts',
  } = envConfig === true ? {} : envConfig
  if (!prefixes?.length)
    return

  // 后读的文件覆盖前面的同名变量；先在隔离副本中全量展开变量引用，再按前缀筛选。
  const files = ['.env', '.env.local', `.env.${mode}`, `.env.${mode}.local`]
    .map(file => path.join(root, usePlatformDir ? platform : '', file))
    .filter(isFile)
  const { parsed } = config({ path: files, processEnv: {}, override: true, quiet: true })
  const expandTarget: Record<string, string> = intoProcess
    ? Object.fromEntries(Object.entries(process.env).filter((entry): entry is [string, string] => entry[1] !== undefined))
    : {}
  const { parsed: expanded } = expand({
    parsed: parsed ?? {},
    processEnv: expandTarget,
  })
  const env = Object.fromEntries(
    Object.entries(expanded ?? {}).filter(([key]) => prefixes.some(prefix => key.startsWith(prefix))),
  )
  if (intoProcess) {
    for (const [key, value] of Object.entries(env)) {
      if (process.env[key] === undefined)
        process.env[key] = value
    }
  }
  if (dts !== false)
    generateEnvTypes(dts, env)
  return env
}

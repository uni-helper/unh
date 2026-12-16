#!/usr/bin/env node

import process from 'node:process'
import { runCli } from './run'

runCli(process.argv).catch((error) => {
  console.error('Fatal error:', error instanceof Error ? error.message : error)
  process.exitCode = 1
})

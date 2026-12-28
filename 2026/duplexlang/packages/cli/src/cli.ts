#!/usr/bin/env node
import * as fs from 'fs'
import * as path from 'path'
import { compileSource, Diagnostic, TypeScriptBridge } from '@duplexlang/core'

function findDplxFiles(targetPath: string): string[] {
  const abs = path.resolve(targetPath)
  if (!fs.existsSync(abs)) return []
  const stat = fs.statSync(abs)
  if (stat.isFile()) {
    return abs.endsWith('.dplx') ? [abs] : []
  }
  const results: string[] = []
  for (const entry of fs.readdirSync(abs, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === 'dist' || entry.name.startsWith('.')) continue
    const full = path.join(abs, entry.name)
    if (entry.isDirectory()) {
      results.push(...findDplxFiles(full))
    } else if (entry.isFile() && entry.name.endsWith('.dplx')) {
      results.push(full)
    }
  }
  return results
}

function formatDiagnostic(file: string, d: Diagnostic): string {
  const line = d.span.start.line + 1
  const col = d.span.start.column + 1
  return `${file}:${line}:${col} - ${d.severity} ${d.code} (${d.source}): ${d.message}`
}

interface DplxConfig {
  include?: string[]
  outDir?: string
  compilerOptions?: {
    target?: string
    module?: string
    strict?: boolean
  }
}

function loadConfig(): DplxConfig | undefined {
  const configPath = path.resolve('dplxconfig.json')
  if (!fs.existsSync(configPath)) return undefined
  try {
    return JSON.parse(fs.readFileSync(configPath, 'utf8')) as DplxConfig
  } catch {
    return undefined
  }
}

function runCheckOrBuild(
  target: string,
  options: { emitTs: boolean; emitJs: boolean; outDir?: string }
): number {
  const files = findDplxFiles(target)
  if (files.length === 0) {
    console.error(`No .dplx files found at '${target}'.`)
    return 1
  }

  const tsBridge = new TypeScriptBridge()
  let errorCount = 0
  const compiledResults: Array<{ file: string; tsCode: string }> = []

  for (const file of files) {
    const source = fs.readFileSync(file, 'utf8')
    const res = compileSource(source, path.basename(file))
    tsBridge.updateFile(file, res.emit)
    const tsDiags = tsBridge.getDiagnostics(file)
    const allDiags = [...res.diagnostics, ...tsDiags]

    for (const d of allDiags) {
      console.error(formatDiagnostic(path.relative(process.cwd(), file), d))
      if (d.severity === 'error') errorCount++
    }

    compiledResults.push({ file, tsCode: res.emit.tsCode })
  }

  // Enforce noEmitOnError: never emit .ts or .js if any task/type/syntax errors exist
  if (errorCount > 0) {
    console.error(`\nFound ${errorCount} error(s). Emit skipped.`)
    return 1
  }

  for (const item of compiledResults) {
    const baseOut = options.outDir
      ? path.join(path.resolve(options.outDir), path.basename(item.file).replace(/\.dplx$/, ''))
      : item.file.replace(/\.dplx$/, '')

    if (options.emitTs) {
      const tsDest = `${baseOut}.ts`
      fs.mkdirSync(path.dirname(tsDest), { recursive: true })
      fs.writeFileSync(tsDest, item.tsCode, 'utf8')
      console.log(`Emitted: ${path.relative(process.cwd(), tsDest)}`)
    }

    if (options.emitJs) {
      const jsCode = tsBridge.emitJavaScript(item.file)
      if (jsCode !== undefined) {
        const jsDest = `${baseOut}.js`
        fs.mkdirSync(path.dirname(jsDest), { recursive: true })
        fs.writeFileSync(jsDest, jsCode, 'utf8')
        console.log(`Emitted: ${path.relative(process.cwd(), jsDest)}`)
      }
    }
  }

  console.log(`\nChecked ${files.length} file(s) with 0 errors.`)
  return 0
}

function runInit(): number {
  const configPath = path.resolve('dplxconfig.json')
  if (fs.existsSync(configPath)) {
    console.error('dplxconfig.json already exists.')
    return 1
  }
  const defaultConfig = {
    include: ['**/*.dplx'],
    outDir: './dist',
    compilerOptions: {
      target: 'ES2022',
      strict: true,
    },
  }
  fs.writeFileSync(configPath, JSON.stringify(defaultConfig, null, 2) + '\n', 'utf8')
  console.log('Created dplxconfig.json')
  return 0
}

function main(): void {
  const args = process.argv.slice(2)
  const cmd = args[0]

  if (!cmd || cmd === '--help' || cmd === '-h') {
    console.log('Usage: dplxc <command> [target] [--outDir <dir>] [--js] [--js-only]')
    console.log('Commands:')
    console.log('  check [path]   Run syntax, task lifecycle, and TypeScript checks')
    console.log('  build [path]   Check and emit .ts files (add --js or --js-only for JavaScript)')
    console.log('  init           Create dplxconfig.json')
    process.exit(0)
  }

  if (cmd === 'init') {
    process.exit(runInit())
  }

  const config = loadConfig()
  const outIdx = args.indexOf('--outDir')
  const outDir = outIdx >= 0 ? args[outIdx + 1] : config?.outDir
  const emitJs = args.includes('--js') || args.includes('--js-only')
  const emitTs = !args.includes('--js-only')
  const target = args[1] && !args[1].startsWith('--') ? args[1] : '.'

  if (cmd === 'check') {
    process.exit(runCheckOrBuild(target, { emitTs: false, emitJs: false }))
  } else if (cmd === 'build') {
    process.exit(runCheckOrBuild(target, { emitTs, emitJs, outDir }))
  } else {
    console.error(`Unknown command: ${cmd}`)
    process.exit(1)
  }
}

main()

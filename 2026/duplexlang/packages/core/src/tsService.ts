import * as path from 'path'
import * as ts from 'typescript'
import { EmitResult } from './emitter'
import { Diagnostic, SourceSpan } from './types'

interface VirtualFile {
  version: number
  content: string
  emit: EmitResult
  dplxPath: string
}

export class TypeScriptBridge {
  private files = new Map<string, VirtualFile>()
  private service: ts.LanguageService

  private currentDir = process.cwd()
  private host: ts.LanguageServiceHost

  constructor(private compilerOptions: ts.CompilerOptions = {
    target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.CommonJS,
    moduleResolution: ts.ModuleResolutionKind.Node10,
    strict: true,
    esModuleInterop: true,
    skipLibCheck: true,
  }) {
    this.host = {
      getScriptFileNames: () => Array.from(this.files.keys()),
      getScriptVersion: (fileName) => {
        const vf = this.files.get(path.normalize(fileName))
        return vf ? String(vf.version) : '0'
      },
      getScriptSnapshot: (fileName) => {
        const norm = path.normalize(fileName)
        const vf = this.files.get(norm)
        if (vf) return ts.ScriptSnapshot.fromString(vf.content)
        if (ts.sys.fileExists(norm)) {
          const text = ts.sys.readFile(norm)
          return text !== undefined ? ts.ScriptSnapshot.fromString(text) : undefined
        }
        return undefined
      },
      getCurrentDirectory: () => this.currentDir,
      getCompilationSettings: () => this.compilerOptions,
      getDefaultLibFileName: (options) => ts.getDefaultLibFilePath(options),
      fileExists: (fileName) => {
        const norm = path.normalize(fileName)
        return this.files.has(norm) || ts.sys.fileExists(norm)
      },
      readFile: (fileName) => {
        const norm = path.normalize(fileName)
        const vf = this.files.get(norm)
        return vf ? vf.content : ts.sys.readFile(norm)
      },
      directoryExists: (dirName) => ts.sys.directoryExists(dirName),
      getDirectories: (dirName) => ts.sys.getDirectories(dirName),
    }

    this.service = ts.createLanguageService(this.host, ts.createDocumentRegistry())
  }

  public setCurrentDirectory(dir: string): void {
    this.currentDir = path.normalize(dir)
    const typesDir = path.join(this.currentDir, 'node_modules', '@types')
    if (ts.sys.directoryExists(typesDir)) {
      this.compilerOptions = {
        ...this.compilerOptions,
        typeRoots: [typesDir],
      }
    }
    this.service = ts.createLanguageService(this.host, ts.createDocumentRegistry())
  }

  private findProjectRoot(startDir: string): string | undefined {
    let dir = path.resolve(startDir)
    while (true) {
      if (
        ts.sys.directoryExists(path.join(dir, 'node_modules', '@types')) ||
        ts.sys.fileExists(path.join(dir, 'package.json'))
      ) {
        return dir
      }
      const parent = path.dirname(dir)
      if (parent === dir) return undefined
      dir = parent
    }
  }

  public updateFile(dplxPath: string, emit: EmitResult): string {
    if (!this.compilerOptions.typeRoots) {
      const root = this.findProjectRoot(path.dirname(dplxPath))
      if (root) {
        this.setCurrentDirectory(root)
      }
    }
    const tsPath = path.normalize(dplxPath.replace(/\.dplx$/, '.ts'))
    const existing = this.files.get(tsPath)
    this.files.set(tsPath, {
      version: existing ? existing.version + 1 : 1,
      content: emit.tsCode,
      emit,
      dplxPath: path.normalize(dplxPath),
    })
    return tsPath
  }

  public getDiagnostics(dplxPath: string): Diagnostic[] {
    const tsPath = path.normalize(dplxPath.replace(/\.dplx$/, '.ts'))
    const vf = this.files.get(tsPath)
    if (!vf) return []

    const tsDiags = [
      ...this.service.getSyntacticDiagnostics(tsPath),
      ...this.service.getSemanticDiagnostics(tsPath),
    ]

    const out: Diagnostic[] = []
    for (const d of tsDiags) {
      if (d.start === undefined || d.length === undefined) continue
      const mapped = vf.emit.tsSpanToDplxSpan(d.start, d.length)
      const fallbackSpan: SourceSpan = mapped ?? {
        start: { line: 0, column: 0, offset: 0 },
        end: { line: 0, column: 1, offset: 1 },
      }
      out.push({
        code: `TS${d.code}`,
        message: ts.flattenDiagnosticMessageText(d.messageText, '\n'),
        severity: d.category === ts.DiagnosticCategory.Warning ? 'warning' : 'error',
        source: 'typescript',
        span: fallbackSpan,
      })
    }
    return out
  }

  public getDefinitionAt(
    dplxPath: string,
    dplxOffset: number
  ): Array<{ filePath: string; span: SourceSpan }> {
    const tsPath = path.normalize(dplxPath.replace(/\.dplx$/, '.ts'))
    const vf = this.files.get(tsPath)
    if (!vf) return []

    const tsOffset = vf.emit.dplxOffsetToTsOffset(dplxOffset)
    const defs = this.service.getDefinitionAtPosition(tsPath, tsOffset)
    if (!defs) return []

    const results: Array<{ filePath: string; span: SourceSpan }> = []
    for (const def of defs) {
      const targetNorm = path.normalize(def.fileName)
      const targetVf = this.files.get(targetNorm)
      if (targetVf) {
        const mapped = targetVf.emit.tsSpanToDplxSpan(def.textSpan.start, def.textSpan.length)
        if (mapped) {
          results.push({ filePath: targetVf.dplxPath, span: mapped })
        }
      } else if (ts.sys.fileExists(targetNorm)) {
        const content = ts.sys.readFile(targetNorm) ?? ''
        const sf = ts.createSourceFile(targetNorm, content, ts.ScriptTarget.ES2022, true)
        const startLC = sf.getLineAndCharacterOfPosition(def.textSpan.start)
        const endLC = sf.getLineAndCharacterOfPosition(def.textSpan.start + def.textSpan.length)
        results.push({
          filePath: targetNorm,
          span: {
            start: { line: startLC.line, column: startLC.character, offset: def.textSpan.start },
            end: { line: endLC.line, column: endLC.character, offset: def.textSpan.start + def.textSpan.length },
          },
        })
      }
    }
    return results
  }

  public getHoverAt(dplxPath: string, dplxOffset: number): string | undefined {
    const tsPath = path.normalize(dplxPath.replace(/\.dplx$/, '.ts'))
    const vf = this.files.get(tsPath)
    if (!vf) return undefined

    const tsOffset = vf.emit.dplxOffsetToTsOffset(dplxOffset)
    const info = this.service.getQuickInfoAtPosition(tsPath, tsOffset)
    if (!info) return undefined
    const display = ts.displayPartsToString(info.displayParts)
    const doc = ts.displayPartsToString(info.documentation)
    return doc ? `\`\`\`ts\n${display}\n\`\`\`\n${doc}` : `\`\`\`ts\n${display}\n\`\`\``
  }

  public emitJavaScript(dplxPath: string): string | undefined {
    const tsPath = path.normalize(dplxPath.replace(/\.dplx$/, '.ts'))
    const output = this.service.getEmitOutput(tsPath)
    if (output.emitSkipped) return undefined
    const jsFile = output.outputFiles.find((f) => f.name.endsWith('.js') || f.name.endsWith('.mjs') || f.name.endsWith('.cjs'))
    return jsFile?.text
  }
}

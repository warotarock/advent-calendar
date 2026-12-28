import { fileURLToPath, pathToFileURL } from 'url'
import {
  createConnection,
  Diagnostic as LspDiagnostic,
  DiagnosticSeverity,
  DocumentSymbol,
  FoldingRange,
  FoldingRangeKind,
  Hover,
  InitializeParams,
  InitializeResult,
  Location,
  MarkupKind,
  ProposedFeatures,
  Range,
  SemanticTokens,
  SemanticTokensBuilder,
  SemanticTokensLegend,
  SymbolKind,
  TextDocuments,
  TextDocumentSyncKind,
} from 'vscode-languageserver/node'
import { TextDocument } from 'vscode-languageserver-textdocument'
import {
  CompileResult,
  compileSource,
  Diagnostic,
  SourceSpan,
  TypeScriptBridge,
} from '@duplexlang/core'

const connection = createConnection(ProposedFeatures.all)
const documents = new TextDocuments(TextDocument)
const tsBridge = new TypeScriptBridge()
const compiledCache = new Map<string, CompileResult>()

const SEMANTIC_LEGEND: SemanticTokensLegend = {
  tokenTypes: ['namespace', 'type', 'class', 'function', 'variable', 'parameter', 'property', 'keyword', 'task', 'scope'],
  tokenModifiers: ['declaration', 'readonly'],
}

function spanToRange(span: SourceSpan): Range {
  return {
    start: { line: span.start.line, character: span.start.column },
    end: { line: span.end.line, character: span.end.column },
  }
}

function toLspDiagnostic(d: Diagnostic): LspDiagnostic {
  return {
    severity:
      d.severity === 'warning'
        ? DiagnosticSeverity.Warning
        : d.severity === 'info'
          ? DiagnosticSeverity.Information
          : DiagnosticSeverity.Error,
    range: spanToRange(d.span),
    message: d.message,
    code: d.code,
    source: `duplexlang (${d.source})`,
  }
}

function uriToFsPath(uri: string): string {
  try {
    return fileURLToPath(uri)
  } catch {
    return uri
  }
}

function fsPathToUri(fsPath: string): string {
  try {
    return pathToFileURL(fsPath).toString()
  } catch {
    return fsPath
  }
}

function validateDocument(doc: TextDocument): void {
  const fsPath = uriToFsPath(doc.uri)
  const text = doc.getText()
  const res = compileSource(text, fsPath)
  compiledCache.set(doc.uri, res)

  tsBridge.updateFile(fsPath, res.emit)
  const tsDiags = tsBridge.getDiagnostics(fsPath)
  const all = [...res.diagnostics, ...tsDiags].map(toLspDiagnostic)

  connection.sendDiagnostics({ uri: doc.uri, diagnostics: all })
}

connection.onInitialize((params: InitializeParams): InitializeResult => {
  const rootUri = params.workspaceFolders?.[0]?.uri ?? params.rootUri
  if (rootUri) {
    tsBridge.setCurrentDirectory(uriToFsPath(rootUri))
  }
  return {
    capabilities: {
      textDocumentSync: TextDocumentSyncKind.Incremental,
      documentSymbolProvider: true,
      foldingRangeProvider: true,
      definitionProvider: true,
      hoverProvider: true,
      semanticTokensProvider: {
        legend: SEMANTIC_LEGEND,
        full: true,
      },
    },
  }
})

documents.onDidOpen((e) => validateDocument(e.document))
documents.onDidChangeContent((e) => validateDocument(e.document))
documents.onDidClose((e) => {
  compiledCache.delete(e.document.uri)
  connection.sendDiagnostics({ uri: e.document.uri, diagnostics: [] })
})

connection.onDocumentSymbol((params): DocumentSymbol[] => {
  const cached = compiledCache.get(params.textDocument.uri)
  if (!cached) return []

  const symbols: DocumentSymbol[] = []
  for (const stmt of cached.program.statements) {
    if (stmt.kind === 'FunctionDecl') {
      const children: DocumentSymbol[] = []
      for (const p of stmt.params) {
        children.push({
          name: p.name,
          detail: p.typeText,
          kind: SymbolKind.Variable,
          range: spanToRange(p.span),
          selectionRange: spanToRange(p.nameSpan),
        })
      }
      if (stmt.scopeDirective) {
        children.push({
          name: `scope ${stmt.scopeDirective.scopeName}`,
          kind: SymbolKind.Namespace,
          range: spanToRange(stmt.scopeDirective.span),
          selectionRange: spanToRange(stmt.scopeDirective.span),
        })
      }
      symbols.push({
        name: stmt.name,
        detail: stmt.returnTypeText ?? 'void',
        kind: SymbolKind.Function,
        range: spanToRange(stmt.span),
        selectionRange: spanToRange(stmt.nameSpan),
        children,
      })
    } else if (stmt.kind === 'ClassDecl') {
      const children: DocumentSymbol[] = stmt.members.map((m) => ({
        name: m.name,
        detail: m.access,
        kind:
          m.kind === 'constructor'
            ? SymbolKind.Constructor
            : m.kind === 'method'
              ? SymbolKind.Method
              : SymbolKind.Property,
        range: spanToRange(m.span),
        selectionRange: spanToRange(m.nameSpan),
      }))
      symbols.push({
        name: stmt.name,
        kind: SymbolKind.Class,
        range: spanToRange(stmt.span),
        selectionRange: spanToRange(stmt.nameSpan),
        children,
      })
    } else if (stmt.kind === 'InterfaceDecl') {
      symbols.push({
        name: stmt.name,
        kind: SymbolKind.Interface,
        range: spanToRange(stmt.span),
        selectionRange: spanToRange(stmt.nameSpan),
      })
    } else if (stmt.kind === 'TypeAliasDecl') {
      symbols.push({
        name: stmt.name,
        kind: SymbolKind.TypeParameter,
        range: spanToRange(stmt.span),
        selectionRange: spanToRange(stmt.nameSpan),
      })
    } else if (stmt.kind === 'VarDecl') {
      symbols.push({
        name: stmt.name,
        detail: stmt.declKind,
        kind: stmt.declKind === 'const' ? SymbolKind.Constant : SymbolKind.Variable,
        range: spanToRange(stmt.span),
        selectionRange: spanToRange(stmt.nameSpan),
      })
    }
  }
  return symbols
})

connection.onFoldingRanges((params): FoldingRange[] => {
  const cached = compiledCache.get(params.textDocument.uri)
  if (!cached) return []

  const ranges: FoldingRange[] = []
  for (const pair of cached.lex.indentPairs) {
    if (pair.endLine > pair.startLine) {
      ranges.push({
        startLine: pair.startLine,
        endLine: pair.endLine,
        kind: FoldingRangeKind.Region,
      })
    }
  }
  for (const c of cached.lex.comments) {
    if (c.span.end.line > c.span.start.line) {
      ranges.push({
        startLine: c.span.start.line,
        endLine: c.span.end.line,
        kind: FoldingRangeKind.Comment,
      })
    }
  }
  return ranges
})

connection.onDefinition((params): Location[] => {
  const doc = documents.get(params.textDocument.uri)
  const cached = compiledCache.get(params.textDocument.uri)
  if (!doc || !cached) return []

  const offset = doc.offsetAt(params.position)
  const tok = cached.lex.tokens.find(
    (t) => t.kind === 'IDENT' && offset >= t.span.start.offset && offset <= t.span.end.offset
  )

  if (tok) {
    const localMatches = cached.analysis.definitions.filter((d) => d.name === tok.value)
    if (localMatches.length > 0) {
      return localMatches.map((m) => ({
        uri: params.textDocument.uri,
        range: spanToRange(m.span),
      }))
    }
  }

  const fsPath = uriToFsPath(params.textDocument.uri)
  const tsDefs = tsBridge.getDefinitionAt(fsPath, offset)
  return tsDefs.map((d) => ({
    uri: fsPathToUri(d.filePath),
    range: spanToRange(d.span),
  }))
})

connection.onHover((params): Hover | null => {
  const doc = documents.get(params.textDocument.uri)
  const cached = compiledCache.get(params.textDocument.uri)
  if (!doc || !cached) return null

  const offset = doc.offsetAt(params.position)
  const parts: string[] = []

  const taskHover = cached.analysis.hovers.find(
    (h) => offset >= h.span.start.offset && offset <= h.span.end.offset
  )
  if (taskHover) {
    parts.push(taskHover.markdown)
  }

  const fsPath = uriToFsPath(params.textDocument.uri)
  const tsHover = tsBridge.getHoverAt(fsPath, offset)
  if (tsHover) {
    parts.push(tsHover)
  }

  if (parts.length === 0) return null
  return {
    contents: {
      kind: MarkupKind.Markdown,
      value: parts.join('\n\n---\n\n'),
    },
  }
})

connection.languages.semanticTokens.on((params): SemanticTokens => {
  const cached = compiledCache.get(params.textDocument.uri)
  const builder = new SemanticTokensBuilder()
  if (!cached) return builder.build()

  const sortedDefs = [...cached.analysis.definitions].sort((a, b) =>
    a.span.start.line !== b.span.start.line
      ? a.span.start.line - b.span.start.line
      : a.span.start.column - b.span.start.column
  )

  for (const def of sortedDefs) {
    let typeIdx = 4 // variable
    if (def.kind === 'scope') typeIdx = 9
    else if (def.kind === 'type' || def.kind === 'interface') typeIdx = 1
    else if (def.kind === 'class') typeIdx = 2
    else if (def.kind === 'function' || def.kind === 'method') typeIdx = 3
    else if (def.kind === 'property') typeIdx = 6
    else if (def.kind === 'task') typeIdx = 8

    const len = def.span.end.offset - def.span.start.offset
    if (len > 0) {
      builder.push(def.span.start.line, def.span.start.column, len, typeIdx, 1)
    }
  }
  return builder.build()
})

documents.listen(connection)
connection.listen()

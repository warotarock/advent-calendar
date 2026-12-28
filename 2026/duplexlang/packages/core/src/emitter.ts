import {
  BlockNode,
  ClassDeclNode,
  ExprNode,
  ForStmtNode,
  FunctionDeclNode,
  IfStmtNode,
  ParamNode,
  ProgramNode,
  SourcePos,
  SourceSpan,
  StatementNode,
} from './types'

export interface MappingEntry {
  dplxSpan: SourceSpan
  tsSpan: SourceSpan
}

export interface EmitResult {
  tsCode: string
  mappings: MappingEntry[]
  dplxOffsetToTsOffset: (offset: number) => number
  tsSpanToDplxSpan: (startOffset: number, length: number) => SourceSpan | undefined
}

export function emitTypeScript(program: ProgramNode): EmitResult {
  let out = ''
  let line = 0
  let column = 0
  let offset = 0
  const mappings: MappingEntry[] = []

  const pos = (): SourcePos => ({ line, column, offset })

  const write = (text: string): void => {
    for (let i = 0; i < text.length; i++) {
      const ch = text[i]
      out += ch
      offset++
      if (ch === '\n') {
        line++
        column = 0
      } else {
        column++
      }
    }
  }

  const writeMapped = (text: string, dplxSpan?: SourceSpan): void => {
    const start = pos()
    write(text)
    const end = pos()
    if (dplxSpan) {
      mappings.push({ dplxSpan, tsSpan: { start, end } })
    }
  }

  const indentStr = (depth: number): string => '  '.repeat(depth)

  const emitParams = (params: ParamNode[]): void => {
    write('(')
    for (let i = 0; i < params.length; i++) {
      if (i > 0) write(', ')
      const p = params[i]
      writeMapped(p.name, p.nameSpan)
      if (p.typeText) {
        write(': ')
        write(p.typeText)
      }
    }
    write(')')
  }

  const emitBlock = (block: BlockNode, depth: number): void => {
    write('{\n')
    for (const stmt of block.statements) {
      emitStatement(stmt, depth + 1)
    }
    write(indentStr(depth) + '}')
  }

  const emitStatement = (stmt: StatementNode, depth: number): void => {
    const pad = indentStr(depth)
    switch (stmt.kind) {
      case 'ImportDecl':
        write(pad)
        writeMapped(stmt.rawText, stmt.span)
        write(';\n')
        break

      case 'ExportStmt':
        write(pad)
        if (stmt.rawText) writeMapped(stmt.rawText, stmt.span)
        write(';\n')
        break

      case 'TypeAliasDecl':
        write(pad)
        if (stmt.isExport) write('export ')
        writeMapped(stmt.rawText, stmt.span)
        write(';\n')
        break

      case 'InterfaceDecl':
        write(pad)
        if (stmt.isExport) write('export ')
        write('interface ')
        writeMapped(stmt.name, stmt.nameSpan)
        write(' {\n')
        for (const m of stmt.membersText) {
          write(indentStr(depth + 1) + m + ';\n')
        }
        write(pad + '}\n')
        break

      case 'FunctionDecl':
        emitFunction(stmt, depth)
        break

      case 'ClassDecl':
        emitClass(stmt, depth)
        break

      case 'VarDecl':
        write(pad)
        if (stmt.isExport) write('export ')
        write(stmt.declKind + ' ')
        writeMapped(stmt.name, stmt.nameSpan)
        if (stmt.typeText) write(': ' + stmt.typeText)
        if (stmt.init) {
          write(' = ')
          emitExpr(stmt.init, depth)
        }
        write(';\n')
        break

      case 'IfStmt':
        write(pad)
        emitIf(stmt, depth)
        write('\n')
        break

      case 'ForStmt':
        emitFor(stmt, depth)
        break

      case 'ReturnStmt':
        write(pad)
        writeMapped('return', { start: stmt.span.start, end: { ...stmt.span.start, offset: stmt.span.start.offset + 6 } })
        if (stmt.expr) {
          write(' ')
          emitExpr(stmt.expr, depth)
        }
        write(';\n')
        break

      case 'ThrowStmt':
        write(pad + 'throw ')
        emitExpr(stmt.expr, depth)
        write(';\n')
        break

      case 'EndsStmt':
        // Zero-cost: strip `ends <Scope>` and emit inner statements directly
        if (stmt.body) {
          for (const inner of stmt.body.statements) {
            emitStatement(inner, depth)
          }
        }
        break

      case 'ScopeStmt':
        // Zero-cost: strip standalone scope directive
        break

      case 'ExprStmt':
        write(pad)
        emitExpr(stmt.expr, depth)
        write(';\n')
        break

      case 'ErrorStmt':
        write(pad + '/* syntax error */\n')
        break
    }
  }

  const emitFunction = (fn: FunctionDeclNode, depth: number): void => {
    const pad = indentStr(depth)
    write(pad)
    if (fn.isExport) write('export ')
    if (fn.isAsync) write('async ')
    write('function ')
    writeMapped(fn.name, fn.nameSpan)
    emitParams(fn.params)
    if (fn.returnTypeText) {
      write(': ' + fn.returnTypeText)
    }
    write(' ')
    emitBlock(fn.body, depth)
    write('\n')
  }

  const emitClass = (cls: ClassDeclNode, depth: number): void => {
    const pad = indentStr(depth)
    write(pad)
    if (cls.isExport) write('export ')
    write('class ')
    writeMapped(cls.name, cls.nameSpan)
    if (cls.extendsList.length > 0) {
      write(' extends ' + cls.extendsList.join(', '))
    }
    if (cls.implementsList.length > 0) {
      write(' implements ' + cls.implementsList.join(', '))
    }
    write(' {\n')
    for (const m of cls.members) {
      const mPad = indentStr(depth + 1)
      if (m.kind === 'property') {
        write(mPad + m.access + ' ')
        writeMapped(m.name, m.nameSpan)
        if (m.typeText) write(': ' + m.typeText)
        if (m.initExpr) {
          write(' = ')
          emitExpr(m.initExpr, depth + 1)
        }
        write(';\n')
      } else if (m.kind === 'constructor') {
        write(mPad)
        writeMapped('constructor', m.nameSpan)
        emitParams(m.params ?? [])
        write(' ')
        emitBlock(m.body ?? { statements: [], span: m.span }, depth + 1)
        write('\n')
      } else {
        write(mPad + m.access + ' ')
        if (m.isAsync) write('async ')
        writeMapped(m.name, m.nameSpan)
        emitParams(m.params ?? [])
        if (m.returnTypeText) write(': ' + m.returnTypeText)
        write(' ')
        emitBlock(m.body ?? { statements: [], span: m.span }, depth + 1)
        write('\n')
      }
    }
    write(pad + '}\n')
  }

  const emitIf = (stmt: IfStmtNode, depth: number): void => {
    write('if (' + stmt.conditionText + ') ')
    emitBlock(stmt.thenBlock, depth)
    if (stmt.elseBranch) {
      write(' else ')
      if ('kind' in stmt.elseBranch && stmt.elseBranch.kind === 'IfStmt') {
        emitIf(stmt.elseBranch, depth)
      } else {
        emitBlock(stmt.elseBranch as BlockNode, depth)
      }
    }
  }

  const emitFor = (stmt: ForStmtNode, depth: number): void => {
    const pad = indentStr(depth)
    write(pad + 'for (' + stmt.headerText + ') ')
    emitBlock(stmt.body, depth)
    write('\n')
  }

  const emitExpr = (expr: ExprNode, depth: number): void => {
    switch (expr.kind) {
      case 'IdentifierExpr':
        writeMapped(expr.name, expr.span)
        break
      case 'LiteralExpr':
        writeMapped(expr.raw, expr.span)
        break
      case 'MemberExpr':
        emitExpr(expr.object, depth)
        write('.')
        writeMapped(expr.property, expr.propertySpan)
        break
      case 'CallExpr':
        emitExpr(expr.callee, depth)
        write('(')
        for (let i = 0; i < expr.args.length; i++) {
          if (i > 0) write(', ')
          emitExpr(expr.args[i], depth)
        }
        write(')')
        break
      case 'AwaitExpr':
        write('await ')
        emitExpr(expr.expr, depth)
        break
      case 'NewExpr':
        write('new ')
        emitExpr(expr.callee, depth)
        write('(')
        for (let i = 0; i < expr.args.length; i++) {
          if (i > 0) write(', ')
          emitExpr(expr.args[i], depth)
        }
        write(')')
        break
      case 'AssignExpr':
        emitExpr(expr.target, depth)
        write(' ' + expr.operator + ' ')
        emitExpr(expr.value, depth)
        break
      case 'ArrayLiteralExpr':
        if (expr.style === 'inline' || expr.elements.length === 0) {
          write('[')
          for (let i = 0; i < expr.elements.length; i++) {
            if (i > 0) write(', ')
            emitExpr(expr.elements[i], depth)
          }
          write(']')
        } else {
          write('[\n')
          for (let i = 0; i < expr.elements.length; i++) {
            write(indentStr(depth + 1))
            emitExpr(expr.elements[i], depth + 1)
            write(i < expr.elements.length - 1 ? ',\n' : '\n')
          }
          write(indentStr(depth) + ']')
        }
        break
      case 'ObjectLiteralExpr':
        if (expr.properties.length === 0) {
          write('{}')
        } else if (expr.style === 'inline') {
          write('{ ')
          for (let i = 0; i < expr.properties.length; i++) {
            if (i > 0) write(', ')
            const p = expr.properties[i]
            writeMapped(p.key, p.keySpan)
            write(': ')
            emitExpr(p.value, depth)
          }
          write(' }')
        } else {
          write('{\n')
          for (let i = 0; i < expr.properties.length; i++) {
            const p = expr.properties[i]
            write(indentStr(depth + 1))
            writeMapped(p.key, p.keySpan)
            write(': ')
            emitExpr(p.value, depth + 1)
            write(i < expr.properties.length - 1 ? ',\n' : '\n')
          }
          write(indentStr(depth) + '}')
        }
        break
      case 'ArrowFunctionExpr':
        if (expr.isAsync) write('async ')
        emitParams(expr.params)
        if (expr.returnTypeText) write(': ' + expr.returnTypeText)
        write(' => ')
        emitBlock(expr.body, depth)
        break
      case 'RawExpr':
        writeMapped(expr.rawText, expr.span)
        break
    }
  }

  for (const stmt of program.statements) {
    emitStatement(stmt, 0)
  }

  const dplxOffsetToTsOffset = (dplxOffset: number): number => {
    let best: MappingEntry | undefined
    let bestSize = Infinity
    for (const m of mappings) {
      if (dplxOffset >= m.dplxSpan.start.offset && dplxOffset <= m.dplxSpan.end.offset) {
        const size = m.dplxSpan.end.offset - m.dplxSpan.start.offset
        if (size < bestSize) {
          best = m
          bestSize = size
        }
      }
    }
    if (!best) return 0
    const rel = dplxOffset - best.dplxSpan.start.offset
    const tsLen = best.tsSpan.end.offset - best.tsSpan.start.offset
    return best.tsSpan.start.offset + Math.min(rel, tsLen)
  }

  const tsSpanToDplxSpan = (startOffset: number, length: number): SourceSpan | undefined => {
    const endOffset = startOffset + length
    let best: MappingEntry | undefined
    let bestSize = Infinity
    for (const m of mappings) {
      if (startOffset >= m.tsSpan.start.offset && endOffset <= m.tsSpan.end.offset) {
        const size = m.tsSpan.end.offset - m.tsSpan.start.offset
        if (size < bestSize) {
          best = m
          bestSize = size
        }
      }
    }
    if (best) return best.dplxSpan

    // Fallback: closest containing or overlapping span
    for (const m of mappings) {
      if (startOffset >= m.tsSpan.start.offset && startOffset <= m.tsSpan.end.offset) {
        return m.dplxSpan
      }
    }
    return undefined
  }

  return {
    tsCode: out,
    mappings,
    dplxOffsetToTsOffset,
    tsSpanToDplxSpan,
  }
}

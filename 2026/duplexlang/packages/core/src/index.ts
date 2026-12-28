import { analyzeProgram, AnalysisResult } from './analyzer'
import { emitTypeScript, EmitResult } from './emitter'
import { LexResult, tokenize } from './lexer'
import { parse, ParseResult } from './parser'
import { Diagnostic, ProgramNode } from './types'

export * from './types'
export * from './lexer'
export * from './parser'
export * from './emitter'
export * from './analyzer'
export * from './tsService'

export interface CompileResult {
  lex: LexResult
  parse: ParseResult
  program: ProgramNode
  emit: EmitResult
  analysis: AnalysisResult
  diagnostics: Diagnostic[]
}

export function compileSource(source: string, fileName = 'module.dplx'): CompileResult {
  const lex = tokenize(source)
  const parseRes = parse(lex.tokens, source)
  const emit = emitTypeScript(parseRes.program)
  const analysis = analyzeProgram(parseRes.program, fileName)

  const diagnostics: Diagnostic[] = [
    ...lex.diagnostics,
    ...parseRes.diagnostics,
    ...analysis.diagnostics,
  ]

  return {
    lex,
    parse: parseRes,
    program: parseRes.program,
    emit,
    analysis,
    diagnostics,
  }
}

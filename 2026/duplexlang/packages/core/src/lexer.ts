import { CommentTrivia, Diagnostic, SourcePos, SourceSpan, Token, TokenKind } from './types'

export interface LexResult {
  tokens: Token[]
  comments: CommentTrivia[]
  diagnostics: Diagnostic[]
  indentPairs: Array<{ startLine: number; endLine: number }>
}

const TWO_CHAR_OPS = new Set([
  '==', '!=', '<=', '>=', '&&', '||', '++', '--', '+=', '-=', '*=', '/=', '??', '?.'
])
const THREE_CHAR_OPS = new Set(['===', '!=='])

export function tokenize(source: string): LexResult {
  const tokens: Token[] = []
  const comments: CommentTrivia[] = []
  const diagnostics: Diagnostic[] = []
  const indentStack: number[] = [0]
  const indentLineStack: number[] = []
  const indentPairs: Array<{ startLine: number; endLine: number }> = []

  const len = source.length
  let offset = 0
  let line = 0
  let column = 0
  let atLineStart = true
  let pendingComments: CommentTrivia[] = []
  let parenDepth = 0
  let braceDepth = 0
  let bracketDepth = 0

  const pos = (): SourcePos => ({ line, column, offset })

  const advance = (count = 1): void => {
    for (let i = 0; i < count; i++) {
      if (offset >= len) return
      const ch = source[offset]
      offset++
      if (ch === '\n') {
        line++
        column = 0
      } else {
        column++
      }
    }
  }

  const pushDiag = (code: string, message: string, span: SourceSpan): void => {
    diagnostics.push({
      code,
      message,
      severity: 'error',
      source: 'lexer',
      span,
    })
  }

  const emitToken = (kind: TokenKind, value: string, start: SourcePos, end: SourcePos): void => {
    const tok: Token = {
      kind,
      value,
      span: { start, end },
    }
    if (pendingComments.length > 0 && kind !== 'NEWLINE' && kind !== 'INDENT' && kind !== 'DEDENT') {
      tok.leadingComments = pendingComments
      pendingComments = []
    }
    tokens.push(tok)
  }

  const handleLineStart = (): void => {
    // Check if the line is empty or comment-only
    let scan = offset
    let spaces = 0
    let hasTab = false
    const indentStart = pos()

    while (scan < len) {
      const ch = source[scan]
      if (ch === ' ') {
        spaces++
        scan++
      } else if (ch === '\t') {
        hasTab = true
        spaces += 2
        scan++
      } else if (ch === '\r') {
        scan++
      } else {
        break
      }
    }

    // Blank line or EOF
    if (scan >= len || source[scan] === '\n') {
      advance(scan - offset)
      if (offset < len && source[offset] === '\n') {
        advance(1)
      }
      return
    }

    // Comment-only line: consume whitespace, let main loop consume comment
    if (source[scan] === '/' && (source[scan + 1] === '/' || source[scan + 1] === '*')) {
      advance(scan - offset)
      atLineStart = false
      return
    }

    // Advance past indentation
    advance(scan - offset)
    const indentEnd = pos()

    if (hasTab) {
      pushDiag('DPLX1001', 'Tab characters are not allowed in indentation; use 2 spaces.', {
        start: indentStart,
        end: indentEnd,
      })
    }

    // Only emit INDENT / DEDENT when not inside inline parens/brackets/braces
    if (parenDepth === 0 && bracketDepth === 0 && braceDepth === 0) {
      let effectiveSpaces = spaces
      if (spaces % 2 !== 0) {
        pushDiag('DPLX1002', `Indentation must be a multiple of 2 spaces (found ${spaces}).`, {
          start: indentStart,
          end: indentEnd,
        })
        effectiveSpaces = spaces - (spaces % 2)
      }

      const top = indentStack[indentStack.length - 1]
      if (effectiveSpaces > top) {
        if (effectiveSpaces > top + 2) {
          pushDiag(
            'DPLX1003',
            `Indentation increased by more than 2 spaces (${top} -> ${effectiveSpaces}).`,
            { start: indentStart, end: indentEnd }
          )
        }
        indentStack.push(effectiveSpaces)
        indentLineStack.push(Math.max(0, line - 1))
        emitToken('INDENT', '', indentStart, indentEnd)
      } else if (effectiveSpaces < top) {
        while (indentStack.length > 1 && indentStack[indentStack.length - 1] > effectiveSpaces) {
          indentStack.pop()
          const startLine = indentLineStack.pop()
          if (startLine !== undefined) {
            indentPairs.push({ startLine, endLine: Math.max(startLine, line - 1) })
          }
          emitToken('DEDENT', '', indentStart, indentEnd)
        }
        if (indentStack[indentStack.length - 1] !== effectiveSpaces) {
          pushDiag('DPLX1004', `Inconsistent dedent to ${effectiveSpaces} spaces.`, {
            start: indentStart,
            end: indentEnd,
          })
        }
      }
    }

    atLineStart = false
  }

  while (offset < len) {
    if (atLineStart) {
      handleLineStart()
      continue
    }

    const ch = source[offset]

    // Whitespace (mid-line)
    if (ch === ' ' || ch === '\t' || ch === '\r') {
      advance(1)
      continue
    }

    // Newline
    if (ch === '\n') {
      const start = pos()
      // Check if previous non-comment token on this line was SEMICOLON
      if (tokens.length > 0 && tokens[tokens.length - 1].kind === 'SEMICOLON') {
        const semiTok = tokens[tokens.length - 1]
        pushDiag('DPLX1005', 'Semicolons at the end of a line are not allowed.', semiTok.span)
      }
      advance(1)
      const end = pos()
      if (parenDepth === 0 && bracketDepth === 0 && braceDepth === 0) {
        emitToken('NEWLINE', '\n', start, end)
      }
      atLineStart = true
      continue
    }

    // Line comment
    if (ch === '/' && source[offset + 1] === '/') {
      const start = pos()
      let endOff = offset + 2
      while (endOff < len && source[endOff] !== '\n') {
        endOff++
      }
      const text = source.slice(offset, endOff)
      advance(endOff - offset)
      const comment: CommentTrivia = { kind: 'line', text, span: { start, end: pos() } }
      comments.push(comment)
      pendingComments.push(comment)
      continue
    }

    // Block / JSDoc comment
    if (ch === '/' && source[offset + 1] === '*') {
      const start = pos()
      const isJsdoc = source[offset + 2] === '*'
      let endOff = offset + 2
      while (endOff < len && !(source[endOff] === '*' && source[endOff + 1] === '/')) {
        endOff++
      }
      if (endOff < len) {
        endOff += 2
      } else {
        pushDiag('DPLX1006', 'Unterminated block comment.', { start, end: pos() })
      }
      const text = source.slice(offset, endOff)
      advance(endOff - offset)
      const comment: CommentTrivia = {
        kind: isJsdoc ? 'jsdoc' : 'block',
        text,
        span: { start, end: pos() },
      }
      comments.push(comment)
      pendingComments.push(comment)
      continue
    }

    // String literal ('...' or "...")
    if (ch === "'" || ch === '"') {
      const quote = ch
      const start = pos()
      let endOff = offset + 1
      while (endOff < len && source[endOff] !== quote && source[endOff] !== '\n') {
        if (source[endOff] === '\\' && endOff + 1 < len) {
          endOff += 2
        } else {
          endOff++
        }
      }
      if (endOff < len && source[endOff] === quote) {
        endOff++
      } else {
        pushDiag('DPLX1007', 'Unterminated string literal.', { start, end: pos() })
      }
      const val = source.slice(offset, endOff)
      advance(endOff - offset)
      emitToken('STRING', val, start, pos())
      continue
    }

    // Template literal (`...`)
    if (ch === '`') {
      const start = pos()
      let endOff = offset + 1
      while (endOff < len && source[endOff] !== '`') {
        if (source[endOff] === '\\' && endOff + 1 < len) {
          endOff += 2
        } else {
          endOff++
        }
      }
      if (endOff < len && source[endOff] === '`') {
        endOff++
      } else {
        pushDiag('DPLX1008', 'Unterminated template literal.', { start, end: pos() })
      }
      const val = source.slice(offset, endOff)
      advance(endOff - offset)
      emitToken('TEMPLATE', val, start, pos())
      continue
    }

    // Number literal
    if (/[0-9]/.test(ch)) {
      const start = pos()
      let endOff = offset
      while (endOff < len && /[0-9a-zA-Z_.]/.test(source[endOff])) {
        if (source[endOff] === '.' && source[endOff + 1] === '.') break
        endOff++
      }
      const val = source.slice(offset, endOff)
      advance(endOff - offset)
      emitToken('NUMBER', val, start, pos())
      continue
    }

    // Identifier / keyword
    if (/[a-zA-Z_$]/.test(ch)) {
      const start = pos()
      let endOff = offset + 1
      while (endOff < len && /[a-zA-Z0-9_$]/.test(source[endOff])) {
        endOff++
      }
      const val = source.slice(offset, endOff)
      advance(endOff - offset)
      emitToken('IDENT', val, start, pos())
      continue
    }

    // Arrow =>
    if (ch === '=' && source[offset + 1] === '>') {
      const start = pos()
      advance(2)
      emitToken('ARROW', '=>', start, pos())
      continue
    }

    // 3-char operators
    const three = source.slice(offset, offset + 3)
    if (THREE_CHAR_OPS.has(three)) {
      const start = pos()
      advance(3)
      emitToken('OPERATOR', three, start, pos())
      continue
    }

    // 2-char operators
    const two = source.slice(offset, offset + 2)
    if (TWO_CHAR_OPS.has(two)) {
      const start = pos()
      advance(2)
      emitToken('OPERATOR', two, start, pos())
      continue
    }

    // Single-char punctuation / operators
    const start = pos()
    advance(1)
    const end = pos()

    switch (ch) {
      case '(':
        parenDepth++
        emitToken('LPAREN', ch, start, end)
        break
      case ')':
        if (parenDepth > 0) parenDepth--
        emitToken('RPAREN', ch, start, end)
        break
      case '{':
        // Check if this is `{` at end of line (indented object) vs inline
        braceDepth++
        emitToken('LBRACE', ch, start, end)
        break
      case '}':
        if (braceDepth > 0) braceDepth--
        emitToken('RBRACE', ch, start, end)
        break
      case '[':
        bracketDepth++
        emitToken('LBRACKET', ch, start, end)
        break
      case ']':
        if (bracketDepth > 0) bracketDepth--
        emitToken('RBRACKET', ch, start, end)
        break
      case ':':
        emitToken('COLON', ch, start, end)
        break
      case ',':
        emitToken('COMMA', ch, start, end)
        break
      case '.':
        emitToken('DOT', ch, start, end)
        break
      case ';':
        emitToken('SEMICOLON', ch, start, end)
        break
      case '&':
        emitToken('AMP', ch, start, end)
        break
      case '|':
        emitToken('PIPE', ch, start, end)
        break
      case '>':
        emitToken('GT', ch, start, end)
        break
      case '<':
        emitToken('LT', ch, start, end)
        break
      case '=':
        emitToken('EQ', ch, start, end)
        break
      default:
        emitToken('OPERATOR', ch, start, end)
        break
    }
  }

  // Check trailing semicolon at EOF
  if (tokens.length > 0 && tokens[tokens.length - 1].kind === 'SEMICOLON') {
    const semiTok = tokens[tokens.length - 1]
    pushDiag('DPLX1005', 'Semicolons at the end of a line are not allowed.', semiTok.span)
  }

  // Close remaining indents
  const eofPos = pos()
  while (indentStack.length > 1) {
    indentStack.pop()
    const startLine = indentLineStack.pop()
    if (startLine !== undefined) {
      indentPairs.push({ startLine, endLine: Math.max(startLine, line) })
    }
    emitToken('DEDENT', '', eofPos, eofPos)
  }

  emitToken('EOF', '', eofPos, eofPos)
  return { tokens, comments, diagnostics, indentPairs }
}

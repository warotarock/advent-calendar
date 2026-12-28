import {
  BlockNode,
  ClassDeclNode,
  ClassMemberNode,
  Diagnostic,
  EndsStmtNode,
  ExprNode,
  ForStmtNode,
  FunctionDeclNode,
  IfStmtNode,
  InterfaceDeclNode,
  ParamNode,
  ProgramNode,
  ScopeDirective,
  SourceSpan,
  StatementNode,
  StepItem,
  StepPath,
  StepsBlock,
  TaskExprNode,
  TaskTarget,
  Token,
  TypeAliasDeclNode,
  VarDeclNode,
} from './types'

export interface ParseResult {
  program: ProgramNode
  diagnostics: Diagnostic[]
}

const TASK_KEYWORDS = new Set(['todo', 'completes', 'done', 'guards', 'scope', 'steps', 'ends'])

export function parse(tokens: Token[], source: string): ParseResult {
  const diagnostics: Diagnostic[] = []
  let idx = 0

  const peek = (offset = 0): Token => {
    const target = idx + offset
    return target < tokens.length ? tokens[target] : tokens[tokens.length - 1]
  }

  const advance = (): Token => {
    const tok = peek()
    if (tok.kind !== 'EOF') idx++
    return tok
  }

  const check = (kind: Token['kind'], value?: string): boolean => {
    const tok = peek()
    if (tok.kind !== kind) return false
    if (value !== undefined && tok.value !== value) return false
    return true
  }

  const match = (kind: Token['kind'], value?: string): Token | undefined => {
    if (check(kind, value)) return advance()
    return undefined
  }

  const skipNewlines = (): void => {
    while (check('NEWLINE')) advance()
  }

  const sliceSource = (startOffset: number, endOffset: number): string => {
    return source.slice(startOffset, endOffset)
  }

  const pushDiag = (code: string, message: string, span: SourceSpan): void => {
    diagnostics.push({
      code,
      message,
      severity: 'error',
      source: 'parser',
      span,
    })
  }

  const expectIdent = (context: string): Token => {
    const tok = peek()
    if (tok.kind === 'IDENT') return advance()
    pushDiag('DPLX2001', `Expected identifier (${context}), found '${tok.value || tok.kind}'.`, tok.span)
    return { kind: 'IDENT', value: '__missing__', span: tok.span }
  }

  const synchronizeLine = (): void => {
    while (!check('NEWLINE') && !check('DEDENT') && !check('EOF')) {
      advance()
    }
    match('NEWLINE')
  }

  // Extract raw type text until a task keyword, NEWLINE, INDENT, COMMA, RPAREN, EQ, etc.
  const parseTypeTextUntil = (stopFn: (tok: Token) => boolean): string => {
    const startTok = peek()
    let depth = 0
    let lastTok = startTok
    while (!check('EOF')) {
      const tok = peek()
      if (tok.kind === 'LPAREN' || tok.kind === 'LT' || tok.kind === 'LBRACE' || tok.kind === 'LBRACKET') {
        depth++
      } else if (tok.kind === 'RPAREN' || tok.kind === 'GT' || tok.kind === 'RBRACE' || tok.kind === 'RBRACKET') {
        if (depth === 0 && stopFn(tok)) break
        if (depth > 0) depth--
      } else if (depth === 0 && stopFn(tok)) {
        break
      }
      lastTok = advance()
    }
    if (startTok === peek()) return ''
    return sliceSource(startTok.span.start.offset, lastTok.span.end.offset).trim()
  }

  // Parse TaskExpr: A & B | (C & D)
  const parseTaskExpr = (): TaskExprNode => parseTaskOr()

  const parseTaskOr = (): TaskExprNode => {
    let left = parseTaskAnd()
    while (match('PIPE')) {
      const right = parseTaskAnd()
      left = {
        kind: 'TaskOr',
        left,
        right,
        span: { start: left.span.start, end: right.span.end },
      }
    }
    return left
  }

  const parseTaskAnd = (): TaskExprNode => {
    let left = parseTaskPrimary()
    while (match('AMP')) {
      const right = parseTaskPrimary()
      left = {
        kind: 'TaskAnd',
        left,
        right,
        span: { start: left.span.start, end: right.span.end },
      }
    }
    return left
  }

  const parseTaskPrimary = (): TaskExprNode => {
    const lparen = match('LPAREN')
    if (lparen) {
      const inner = parseTaskExpr()
      const rparen = match('RPAREN')
      const end = rparen ? rparen.span.end : inner.span.end
      return { kind: 'TaskGroup', inner, span: { start: lparen.span.start, end } }
    }
    const id = expectIdent('task expression')
    return { kind: 'TaskRef', name: id.value, span: id.span }
  }

  // Parse `completes varName: Task`, `guards varName: Task`, `todo varName: Task`
  const parseTaskTarget = (requireVar = true): TaskTarget => {
    const first = peek()
    if (first.kind === 'IDENT' && peek(1).kind === 'COLON') {
      const varTok = advance()
      advance() // :
      const taskExpr = parseTaskExpr()
      return {
        varName: varTok.value,
        varSpan: varTok.span,
        taskExpr,
        span: { start: varTok.span.start, end: taskExpr.span.end },
      }
    }
    const taskExpr = parseTaskExpr()
    if (requireVar) {
      pushDiag(
        'DPLX2004',
        `Expected '<varName>: <Task>' target specification (e.g. 'this: ...' or 'arg: ...').`,
        taskExpr.span
      )
    }
    return {
      taskExpr,
      span: taskExpr.span,
    }
  }

  // Parse inline parameter list: (a: string, b: GPUTexture done CreateTex)
  const parseInlineParams = (): ParamNode[] => {
    const params: ParamNode[] = []
    if (!match('LPAREN')) return params
    while (!check('RPAREN') && !check('EOF') && !check('NEWLINE')) {
      const nameTok = expectIdent('parameter name')
      let typeText: string | undefined
      let doneTask: TaskExprNode | undefined
      if (match('COLON')) {
        let prevLine = peek(-1).span.end.line
        typeText = parseTypeTextUntil((t) => {
          if (t.kind === 'COMMA' || t.kind === 'RPAREN') return true
          if (t.kind === 'IDENT' && t.value === 'done') return true
          // Newline-separated parameter: next identifier on a new line followed by `:`
          if (t.span.start.line > prevLine && t.kind === 'IDENT' && peek(1).kind === 'COLON') {
            return true
          }
          prevLine = t.span.end.line
          return false
        })
        if (match('IDENT', 'done')) {
          doneTask = parseTaskExpr()
        }
      }
      const endPos = doneTask ? doneTask.span.end : peek(-1).span.end
      params.push({
        name: nameTok.value,
        nameSpan: nameTok.span,
        typeText: typeText || undefined,
        doneTask,
        span: { start: nameTok.span.start, end: endPos },
      })
      match('COMMA')
    }
    match('RPAREN')
    return params
  }

  const parseStepsBlock = (): StepsBlock => {
    skipNewlines()
    const startTok = peek()
    const paths: StepPath[] = []
    if (match('INDENT')) {
      skipNewlines()
      while (!check('DEDENT') && !check('EOF')) {
        const lineStart = peek()
        const items: StepItem[] = []
        let hasEnds = false
        while (!check('NEWLINE') && !check('DEDENT') && !check('EOF')) {
          if (match('IDENT', 'ends')) {
            hasEnds = true
            break
          }
          let isLoop = false
          if (match('IDENT', 'loops')) {
            isLoop = true
          }
          const stepTok = expectIdent('step name')
          items.push({ name: stepTok.value, isLoop, span: stepTok.span })
          if (!match('GT')) break
        }
        const endTok = peek(-1)
        paths.push({
          items,
          hasEnds,
          span: { start: lineStart.span.start, end: endTok.span.end },
        })
        synchronizeLine()
        skipNewlines()
      }
      match('DEDENT')
    }
    return {
      paths,
      span: { start: startTok.span.start, end: peek(-1).span.end },
    }
  }

  const parseBlock = (): BlockNode => {
    skipNewlines()
    const startPos = peek().span.start
    const statements: StatementNode[] = []
    if (match('INDENT')) {
      skipNewlines()
      while (!check('DEDENT') && !check('EOF')) {
        statements.push(parseStatement())
        skipNewlines()
      }
      match('DEDENT')
    }
    const endPos = statements.length > 0 ? statements[statements.length - 1].span.end : startPos
    return { statements, span: { start: startPos, end: endPos } }
  }

  // Parse inline brace block: { stmt }
  const parseOneLineBraceBlock = (): BlockNode => {
    const lbrace = advance() // {
    const statements: StatementNode[] = []
    while (!check('RBRACE') && !check('NEWLINE') && !check('EOF')) {
      statements.push(parseStatement(true))
    }
    const rbrace = match('RBRACE')
    return {
      statements,
      span: { start: lbrace.span.start, end: rbrace ? rbrace.span.end : peek(-1).span.end },
    }
  }

  const parseFunctionBodyOrExtended = (
    base: {
      params: ParamNode[]
      returnTypeText?: string
      todoTask?: TaskExprNode
      argTodos: TaskTarget[]
      completes: TaskTarget[]
      guards: TaskTarget[]
      scopeDirective?: ScopeDirective
      stepsBlock?: StepsBlock
      endsScope?: string
      endsSpan?: SourceSpan
    }
  ): { isExtended: boolean; body: BlockNode } => {
    skipNewlines()
    // Check if the indented block starts with extended sections (`arguments`, `returns`, `scope`, `steps`, `completes`, `todo`, `guards`, `body`)
    if (check('INDENT')) {
      const next = peek(1)
      if (
        next.kind === 'IDENT' &&
        (next.value === 'arguments' ||
          next.value === 'returns' ||
          next.value === 'scope' ||
          next.value === 'steps' ||
          next.value === 'completes' ||
          next.value === 'todo' ||
          next.value === 'guards' ||
          next.value === 'body')
      ) {
        advance() // INDENT
        skipNewlines()
        let body: BlockNode = { statements: [], span: next.span }
        while (!check('DEDENT') && !check('EOF')) {
          const sec = peek()
          if (sec.kind === 'IDENT' && sec.value === 'arguments') {
            advance()
            skipNewlines()
            if (match('INDENT')) {
              skipNewlines()
              while (!check('DEDENT') && !check('EOF')) {
                const pName = expectIdent('extended argument')
                let pType: string | undefined
                let doneTask: TaskExprNode | undefined
                if (match('COLON')) {
                  pType = parseTypeTextUntil(
                    (t) => t.kind === 'NEWLINE' || (t.kind === 'IDENT' && t.value === 'done')
                  )
                  if (match('IDENT', 'done')) {
                    doneTask = parseTaskExpr()
                  }
                }
                base.params.push({
                  name: pName.value,
                  nameSpan: pName.span,
                  typeText: pType || undefined,
                  doneTask,
                  span: { start: pName.span.start, end: peek(-1).span.end },
                })
                synchronizeLine()
                skipNewlines()
              }
              match('DEDENT')
            }
          } else if (sec.kind === 'IDENT' && sec.value === 'returns') {
            advance()
            skipNewlines()
            if (match('INDENT')) {
              skipNewlines()
              while (!check('DEDENT') && !check('EOF')) {
                base.returnTypeText = parseTypeTextUntil(
                  (t) => t.kind === 'NEWLINE' || (t.kind === 'IDENT' && t.value === 'todo')
                )
                if (match('IDENT', 'todo')) {
                  base.todoTask = parseTaskExpr()
                }
                synchronizeLine()
                skipNewlines()
              }
              match('DEDENT')
            }
          } else if (sec.kind === 'IDENT' && sec.value === 'scope') {
            advance()
            const sName = expectIdent('scope name')
            base.scopeDirective = { scopeName: sName.value, nameSpan: sName.span, span: { start: sec.span.start, end: sName.span.end } }
            skipNewlines()
            // Optional nested steps inside scope
            if (check('INDENT')) {
              advance()
              skipNewlines()
              while (!check('DEDENT') && !check('EOF')) {
                if (match('IDENT', 'steps')) {
                  match('NEWLINE')
                  base.stepsBlock = parseStepsBlock()
                } else {
                  synchronizeLine()
                }
                skipNewlines()
              }
              match('DEDENT')
            }
          } else if (sec.kind === 'IDENT' && sec.value === 'steps') {
            advance()
            skipNewlines()
            base.stepsBlock = parseStepsBlock()
          } else if (sec.kind === 'IDENT' && sec.value === 'completes') {
            advance()
            skipNewlines()
            if (match('INDENT')) {
              skipNewlines()
              while (!check('DEDENT') && !check('EOF')) {
                base.completes.push(parseTaskTarget(true))
                synchronizeLine()
                skipNewlines()
              }
              match('DEDENT')
            }
          } else if (sec.kind === 'IDENT' && sec.value === 'todo') {
            advance()
            skipNewlines()
            if (match('INDENT')) {
              skipNewlines()
              while (!check('DEDENT') && !check('EOF')) {
                base.argTodos.push(parseTaskTarget(true))
                synchronizeLine()
                skipNewlines()
              }
              match('DEDENT')
            }
          } else if (sec.kind === 'IDENT' && sec.value === 'guards') {
            advance()
            skipNewlines()
            if (match('INDENT')) {
              skipNewlines()
              while (!check('DEDENT') && !check('EOF')) {
                base.guards.push(parseTaskTarget(true))
                synchronizeLine()
                skipNewlines()
              }
              match('DEDENT')
            }
          } else if (sec.kind === 'IDENT' && sec.value === 'body') {
            advance()
            skipNewlines()
            body = parseBlock()
          } else {
            synchronizeLine()
          }
          skipNewlines()
        }
        match('DEDENT')
        return { isExtended: true, body }
      }
    }
    return { isExtended: false, body: parseBlock() }
  }

  const parseTrailingTaskModifiers = (target: {
    returnTypeText?: string
    todoTask?: TaskExprNode
    argTodos: TaskTarget[]
    completes: TaskTarget[]
    guards: TaskTarget[]
    scopeDirective?: ScopeDirective
    endsScope?: string
    endsSpan?: SourceSpan
  }): void => {
    if (match('COLON')) {
      target.returnTypeText = parseTypeTextUntil(
        (t) =>
          t.kind === 'NEWLINE' ||
          t.kind === 'EOF' ||
          (t.kind === 'IDENT' && TASK_KEYWORDS.has(t.value))
      )
    }
    while (check('IDENT') && TASK_KEYWORDS.has(peek().value)) {
      const kw = advance()
      if (kw.value === 'todo') {
        if (peek().kind === 'IDENT' && peek(1).kind === 'COLON') {
          target.argTodos.push(parseTaskTarget(true))
        } else {
          if (target.todoTask) {
            pushDiag(
              'DPLX2005',
              `Multiple return 'todo' annotations are not allowed; use 'todo <var>: <Task>' for argument/receiver tasks.`,
              kw.span
            )
          }
          target.todoTask = parseTaskExpr()
        }
      } else if (kw.value === 'completes') {
        target.completes.push(parseTaskTarget(true))
      } else if (kw.value === 'guards') {
        target.guards.push(parseTaskTarget(true))
      } else if (kw.value === 'scope') {
        const sName = expectIdent('scope name')
        target.scopeDirective = { scopeName: sName.value, nameSpan: sName.span, span: { start: kw.span.start, end: sName.span.end } }
      } else if (kw.value === 'ends') {
        const sName = expectIdent('ends scope name')
        target.endsScope = sName.value
        target.endsSpan = { start: kw.span.start, end: sName.span.end }
      } else {
        break
      }
    }
  }

  const parseFunctionDecl = (isExport: boolean, isAsync: boolean): FunctionDeclNode => {
    const fnTok = advance() // function
    const nameTok = expectIdent('function name')
    const params = parseInlineParams()
    const meta: {
      params: ParamNode[]
      returnTypeText?: string
      todoTask?: TaskExprNode
      argTodos: TaskTarget[]
      completes: TaskTarget[]
      guards: TaskTarget[]
      scopeDirective?: ScopeDirective
      stepsBlock?: StepsBlock
      endsScope?: string
      endsSpan?: SourceSpan
    } = {
      params,
      argTodos: [],
      completes: [],
      guards: [],
    }
    parseTrailingTaskModifiers(meta)
    match('NEWLINE')
    const { isExtended, body } = parseFunctionBodyOrExtended(meta)
    return {
      kind: 'FunctionDecl',
      name: nameTok.value,
      nameSpan: nameTok.span,
      isExport,
      isAsync,
      isExtended,
      params: meta.params,
      returnTypeText: meta.returnTypeText,
      todoTask: meta.todoTask,
      argTodos: meta.argTodos,
      completes: meta.completes,
      guards: meta.guards,
      scopeDirective: meta.scopeDirective,
      stepsBlock: meta.stepsBlock,
      endsScope: meta.endsScope,
      endsSpan: meta.endsSpan,
      body,
      span: { start: fnTok.span.start, end: body.span.end },
    }
  }

  const parseClassDecl = (isExport: boolean): ClassDeclNode => {
    const clsTok = advance() // class
    const nameTok = expectIdent('class name')
    match('NEWLINE')
    skipNewlines()

    const extendsList: string[] = []
    const implementsList: string[] = []
    const members: ClassMemberNode[] = []

    if (match('INDENT')) {
      skipNewlines()
      while (!check('DEDENT') && !check('EOF')) {
        const cur = peek()
        if (cur.kind === 'IDENT' && cur.value === 'extends') {
          advance()
          skipNewlines()
          if (match('INDENT')) {
            skipNewlines()
            while (!check('DEDENT') && !check('EOF')) {
              const t = parseTypeTextUntil((tk) => tk.kind === 'NEWLINE')
              if (t) extendsList.push(t)
              synchronizeLine()
              skipNewlines()
            }
            match('DEDENT')
          }
        } else if (cur.kind === 'IDENT' && cur.value === 'implements') {
          advance()
          skipNewlines()
          if (match('INDENT')) {
            skipNewlines()
            while (!check('DEDENT') && !check('EOF')) {
              const t = parseTypeTextUntil((tk) => tk.kind === 'NEWLINE')
              if (t) implementsList.push(t)
              synchronizeLine()
              skipNewlines()
            }
            match('DEDENT')
          }
        } else if (
          cur.kind === 'IDENT' &&
          (cur.value === 'public' || cur.value === 'private' || cur.value === 'protected')
        ) {
          const access = advance().value as 'public' | 'private' | 'protected'
          skipNewlines()
          if (match('INDENT')) {
            skipNewlines()
            while (!check('DEDENT') && !check('EOF')) {
              const propTok = expectIdent('class property')
              let typeText: string | undefined
              let initExpr: ExprNode | undefined
              if (match('COLON')) {
                typeText = parseTypeTextUntil((t) => t.kind === 'NEWLINE' || t.kind === 'EQ')
              }
              if (match('EQ')) {
                initExpr = parseExpression()
              }
              members.push({
                kind: 'property',
                access,
                name: propTok.value,
                nameSpan: propTok.span,
                typeText: typeText || undefined,
                initExpr,
                span: { start: propTok.span.start, end: peek(-1).span.end },
              })
              synchronizeLine()
              skipNewlines()
            }
            match('DEDENT')
          }
        } else if (cur.kind === 'IDENT' && cur.value === 'constructor') {
          const ctorTok = advance()
          const params = parseInlineParams()
          const meta: {
            params: ParamNode[]
            returnTypeText?: string
            todoTask?: TaskExprNode
            argTodos: TaskTarget[]
            completes: TaskTarget[]
            guards: TaskTarget[]
            scopeDirective?: ScopeDirective
            stepsBlock?: StepsBlock
            endsScope?: string
            endsSpan?: SourceSpan
          } = {
            params,
            argTodos: [],
            completes: [],
            guards: [],
          }
          parseTrailingTaskModifiers(meta)
          match('NEWLINE')
          const { body } = parseFunctionBodyOrExtended(meta)
          members.push({
            kind: 'constructor',
            access: 'public',
            name: 'constructor',
            nameSpan: ctorTok.span,
            params: meta.params,
            todoTask: meta.todoTask,
            argTodos: meta.argTodos,
            completes: meta.completes,
            guards: meta.guards,
            scopeDirective: meta.scopeDirective,
            stepsBlock: meta.stepsBlock,
            endsScope: meta.endsScope,
            endsSpan: meta.endsSpan,
            body,
            span: { start: ctorTok.span.start, end: body.span.end },
          })
        } else if (cur.kind === 'IDENT') {
          let isAsync = false
          if (cur.value === 'async' && peek(1).kind === 'IDENT') {
            isAsync = true
            advance()
          }
          const mTok = advance()
          const params = parseInlineParams()
          const meta: {
            params: ParamNode[]
            returnTypeText?: string
            todoTask?: TaskExprNode
            argTodos: TaskTarget[]
            completes: TaskTarget[]
            guards: TaskTarget[]
            scopeDirective?: ScopeDirective
            stepsBlock?: StepsBlock
            endsScope?: string
            endsSpan?: SourceSpan
          } = {
            params,
            argTodos: [],
            completes: [],
            guards: [],
          }
          parseTrailingTaskModifiers(meta)
          match('NEWLINE')
          const { body } = parseFunctionBodyOrExtended(meta)
          members.push({
            kind: 'method',
            access: 'public',
            name: mTok.value,
            nameSpan: mTok.span,
            isAsync,
            params: meta.params,
            returnTypeText: meta.returnTypeText,
            todoTask: meta.todoTask,
            argTodos: meta.argTodos,
            completes: meta.completes,
            guards: meta.guards,
            scopeDirective: meta.scopeDirective,
            stepsBlock: meta.stepsBlock,
            endsScope: meta.endsScope,
            endsSpan: meta.endsSpan,
            body,
            span: { start: mTok.span.start, end: body.span.end },
          })
        } else {
          synchronizeLine()
        }
        skipNewlines()
      }
      match('DEDENT')
    }

    return {
      kind: 'ClassDecl',
      name: nameTok.value,
      nameSpan: nameTok.span,
      isExport,
      extendsList,
      implementsList,
      members,
      span: { start: clsTok.span.start, end: peek(-1).span.end },
    }
  }

  const parseInterfaceDecl = (isExport: boolean): InterfaceDeclNode => {
    const ifTok = advance() // interface
    const nameTok = expectIdent('interface name')
    match('NEWLINE')
    skipNewlines()
    const membersText: string[] = []
    if (match('INDENT')) {
      skipNewlines()
      while (!check('DEDENT') && !check('EOF')) {
        const lineStart = peek()
        while (!check('NEWLINE') && !check('DEDENT') && !check('EOF')) advance()
        const lineEnd = peek(-1)
        membersText.push(sliceSource(lineStart.span.start.offset, lineEnd.span.end.offset))
        match('NEWLINE')
        skipNewlines()
      }
      match('DEDENT')
    }
    return {
      kind: 'InterfaceDecl',
      name: nameTok.value,
      nameSpan: nameTok.span,
      isExport,
      membersText,
      span: { start: ifTok.span.start, end: peek(-1).span.end },
    }
  }

  const parseIfStmt = (): IfStmtNode => {
    const ifTok = advance() // if
    const condStart = peek()
    let stepLabel: string | undefined
    let stepLabelSpan: SourceSpan | undefined
    let lastCondTok = condStart

    while (!check('NEWLINE') && !check('LBRACE') && !check('EOF')) {
      if (check('IDENT', 'steps')) {
        advance()
        const lbl = expectIdent('step label')
        stepLabel = lbl.value
        stepLabelSpan = lbl.span
        break
      }
      lastCondTok = advance()
    }
    const conditionText = sliceSource(condStart.span.start.offset, lastCondTok.span.end.offset).trim()
    const conditionSpan: SourceSpan = { start: condStart.span.start, end: lastCondTok.span.end }

    let thenBlock: BlockNode
    let isOneLine = false
    if (check('LBRACE')) {
      isOneLine = true
      thenBlock = parseOneLineBraceBlock()
      match('NEWLINE')
    } else {
      match('NEWLINE')
      thenBlock = parseBlock()
    }

    let elseBranch: IfStmtNode | BlockNode | undefined
    skipNewlines()
    if (match('IDENT', 'else')) {
      if (check('IDENT', 'if')) {
        elseBranch = parseIfStmt()
      } else {
        match('NEWLINE')
        elseBranch = parseBlock()
      }
    }

    const endPos = elseBranch ? elseBranch.span.end : thenBlock.span.end
    return {
      kind: 'IfStmt',
      conditionText,
      conditionSpan,
      stepLabel,
      stepLabelSpan,
      thenBlock,
      elseBranch,
      isOneLine,
      span: { start: ifTok.span.start, end: endPos },
    }
  }

  const parseForStmt = (): ForStmtNode => {
    const forTok = advance() // for
    const headerStart = peek()
    let forKind: 'c-style' | 'for-of' = 'c-style'
    let loopVar: string | undefined
    let loopVarSpan: SourceSpan | undefined

    if ((check('IDENT', 'const') || check('IDENT', 'let')) && peek(1).kind === 'IDENT' && peek(2).kind === 'IDENT' && peek(2).value === 'of') {
      forKind = 'for-of'
      loopVar = peek(1).value
      loopVarSpan = peek(1).span
    }

    let lastTok = headerStart
    while (!check('NEWLINE') && !check('EOF')) {
      lastTok = advance()
    }
    const headerText = sliceSource(headerStart.span.start.offset, lastTok.span.end.offset).trim()
    match('NEWLINE')
    const body = parseBlock()
    return {
      kind: 'ForStmt',
      forKind,
      headerText,
      loopVar,
      loopVarSpan,
      body,
      span: { start: forTok.span.start, end: body.span.end },
    }
  }

  const parseVarDecl = (isExport: boolean): VarDeclNode => {
    const kwTok = advance() // const | let
    const declKind = kwTok.value as 'const' | 'let'
    const nameTok = expectIdent('variable name')
    let typeText: string | undefined
    let init: ExprNode | undefined
    if (match('COLON')) {
      typeText = parseTypeTextUntil((t) => t.kind === 'EQ' || t.kind === 'NEWLINE' || t.kind === 'EOF')
    }
    if (match('EQ')) {
      init = parseExpression()
    }
    const endPos = init ? init.span.end : peek(-1).span.end
    return {
      kind: 'VarDecl',
      declKind,
      isExport,
      name: nameTok.value,
      nameSpan: nameTok.span,
      typeText: typeText || undefined,
      init,
      span: { start: kwTok.span.start, end: endPos },
    }
  }

  const parseStatement = (inOneLineBrace = false): StatementNode => {
    skipNewlines()
    const tok = peek()

    if (tok.kind === 'IDENT' && tok.value === 'import') {
      const start = tok.span.start
      let last = tok
      while (!check('NEWLINE') && !check('EOF')) last = advance()
      match('NEWLINE')
      return {
        kind: 'ImportDecl',
        rawText: sliceSource(start.offset, last.span.end.offset),
        span: { start, end: last.span.end },
      }
    }

    if (tok.kind === 'IDENT' && tok.value === 'export') {
      advance()
      const next = peek()
      if (next.kind === 'IDENT' && next.value === 'function') {
        return parseFunctionDecl(true, false)
      }
      if (next.kind === 'IDENT' && next.value === 'async' && peek(1).kind === 'IDENT' && peek(1).value === 'function') {
        advance()
        return parseFunctionDecl(true, true)
      }
      if (next.kind === 'IDENT' && next.value === 'class') {
        return parseClassDecl(true)
      }
      if (next.kind === 'IDENT' && next.value === 'interface') {
        return parseInterfaceDecl(true)
      }
      if (next.kind === 'IDENT' && (next.value === 'const' || next.value === 'let')) {
        const decl = parseVarDecl(true)
        if (!inOneLineBrace) match('NEWLINE')
        return decl
      }
      if (next.kind === 'IDENT' && next.value === 'type') {
        return parseTypeAlias(true)
      }
      let last = tok
      while (!check('NEWLINE') && !check('EOF')) last = advance()
      match('NEWLINE')
      return {
        kind: 'ExportStmt',
        rawText: sliceSource(tok.span.start.offset, last.span.end.offset),
        span: { start: tok.span.start, end: last.span.end },
      }
    }

    if (tok.kind === 'IDENT' && tok.value === 'type') {
      return parseTypeAlias(false)
    }

    if (tok.kind === 'IDENT' && tok.value === 'interface') {
      return parseInterfaceDecl(false)
    }

    if (tok.kind === 'IDENT' && tok.value === 'function') {
      return parseFunctionDecl(false, false)
    }

    if (tok.kind === 'IDENT' && tok.value === 'async' && peek(1).kind === 'IDENT' && peek(1).value === 'function') {
      advance()
      return parseFunctionDecl(false, true)
    }

    if (tok.kind === 'IDENT' && tok.value === 'class') {
      return parseClassDecl(false)
    }

    if (tok.kind === 'IDENT' && (tok.value === 'const' || tok.value === 'let')) {
      const decl = parseVarDecl(false)
      if (!inOneLineBrace) match('NEWLINE')
      return decl
    }

    if (tok.kind === 'IDENT' && tok.value === 'if') {
      return parseIfStmt()
    }

    if (tok.kind === 'IDENT' && tok.value === 'for') {
      return parseForStmt()
    }

    if (tok.kind === 'IDENT' && tok.value === 'return') {
      const retTok = advance()
      let expr: ExprNode | undefined
      if (!check('NEWLINE') && !check('RBRACE') && !check('DEDENT') && !check('EOF')) {
        expr = parseExpression()
      }
      if (!inOneLineBrace) match('NEWLINE')
      return {
        kind: 'ReturnStmt',
        expr,
        span: { start: retTok.span.start, end: expr ? expr.span.end : retTok.span.end },
      }
    }

    if (tok.kind === 'IDENT' && tok.value === 'throw') {
      const thrTok = advance()
      const expr = parseExpression()
      if (!inOneLineBrace) match('NEWLINE')
      return {
        kind: 'ThrowStmt',
        expr,
        span: { start: thrTok.span.start, end: expr.span.end },
      }
    }

    if (tok.kind === 'IDENT' && tok.value === 'ends') {
      const endsTok = advance()
      const scopeTok = expectIdent('ends scope name')
      match('NEWLINE')
      const body = parseBlock()
      const stmt: EndsStmtNode = {
        kind: 'EndsStmt',
        scopeName: scopeTok.value,
        scopeSpan: scopeTok.span,
        body,
        span: { start: endsTok.span.start, end: body.span.end },
      }
      return stmt
    }

    if (tok.kind === 'IDENT' && tok.value === 'scope') {
      const sTok = advance()
      const nameTok = expectIdent('scope name')
      match('NEWLINE')
      return {
        kind: 'ScopeStmt',
        scopeName: nameTok.value,
        span: { start: sTok.span.start, end: nameTok.span.end },
      }
    }

    // Expression statement
    const exprStart = peek()
    const expr = parseExpression()
    if (!inOneLineBrace) {
      if (
        peek(-1).kind !== 'DEDENT' &&
        !check('NEWLINE') &&
        !check('DEDENT') &&
        !check('EOF') &&
        !check('RBRACE')
      ) {
        pushDiag('DPLX2002', `Unexpected token '${peek().value || peek().kind}' at end of statement.`, peek().span)
        synchronizeLine()
      } else {
        match('NEWLINE')
      }
    }
    return {
      kind: 'ExprStmt',
      expr,
      span: { start: exprStart.span.start, end: expr.span.end },
    }
  }

  const parseTypeAlias = (isExport: boolean): TypeAliasDeclNode => {
    const tTok = advance() // type
    const nameTok = expectIdent('type alias name')
    let last = nameTok
    while (!check('NEWLINE') && !check('EOF')) last = advance()
    match('NEWLINE')
    return {
      kind: 'TypeAliasDecl',
      name: nameTok.value,
      nameSpan: nameTok.span,
      isExport,
      rawText: sliceSource(tTok.span.start.offset, last.span.end.offset),
      span: { start: tTok.span.start, end: last.span.end },
    }
  }

  // ============================================================================
  // Expressions
  // ============================================================================

  const parseExpression = (): ExprNode => {
    const left = parsePostfixOrPrimary()

    // Assignment: x = expr, x += expr
    if (check('EQ') || (check('OPERATOR') && (peek().value === '+=' || peek().value === '-='))) {
      const opTok = advance()
      const right = parseExpression()
      return {
        kind: 'AssignExpr',
        target: left,
        operator: opTok.value,
        value: right,
        span: { start: left.span.start, end: right.span.end },
      }
    }

    // Check if there are binary operators remaining on the same line
    if (
      !check('NEWLINE') &&
      !check('DEDENT') &&
      !check('EOF') &&
      !check('COMMA') &&
      !check('RPAREN') &&
      !check('RBRACE') &&
      !check('RBRACKET') &&
      (check('OPERATOR') || check('EQ') || check('LT') || check('GT') || check('AMP') || check('PIPE') || check('IDENT', 'as'))
    ) {
      const idents: Array<{ name: string; span: SourceSpan }> = []
      collectIdentsFromExpr(left, idents)
      let lastTok = peek(-1)
      let paren = 0
      while (!check('NEWLINE') && !check('DEDENT') && !check('EOF')) {
        const cur = peek()
        if (cur.kind === 'LPAREN' || cur.kind === 'LBRACE' || cur.kind === 'LBRACKET') paren++
        else if (cur.kind === 'RPAREN' || cur.kind === 'RBRACE' || cur.kind === 'RBRACKET') {
          if (paren === 0) break
          paren--
        } else if (paren === 0 && cur.kind === 'COMMA') {
          break
        }
        if (cur.kind === 'IDENT') idents.push({ name: cur.value, span: cur.span })
        lastTok = advance()
      }
      return {
        kind: 'RawExpr',
        rawText: sliceSource(left.span.start.offset, lastTok.span.end.offset),
        referencedIdents: idents,
        span: { start: left.span.start, end: lastTok.span.end },
      }
    }

    return left
  }

  const collectIdentsFromExpr = (expr: ExprNode, out: Array<{ name: string; span: SourceSpan }>): void => {
    if (expr.kind === 'IdentifierExpr') out.push({ name: expr.name, span: expr.span })
    else if (expr.kind === 'MemberExpr') collectIdentsFromExpr(expr.object, out)
    else if (expr.kind === 'CallExpr') {
      collectIdentsFromExpr(expr.callee, out)
      for (const a of expr.args) collectIdentsFromExpr(a, out)
    } else if (expr.kind === 'AwaitExpr') collectIdentsFromExpr(expr.expr, out)
    else if (expr.kind === 'RawExpr') out.push(...expr.referencedIdents)
  }

  const parsePostfixOrPrimary = (): ExprNode => {
    let expr = parsePrimary()

    while (true) {
      if (match('DOT')) {
        const propTok = expectIdent('member property')
        expr = {
          kind: 'MemberExpr',
          object: expr,
          property: propTok.value,
          propertySpan: propTok.span,
          span: { start: expr.span.start, end: propTok.span.end },
        }
      } else if (check('LPAREN')) {
        const lparen = advance()
        const args: ExprNode[] = []
        let style: 'inline' | 'indented-all' | 'indented-trailing' = 'inline'
        while (!check('RPAREN') && !check('EOF')) {
          args.push(parseExpression())
          if (!match('COMMA')) break
        }
        const rparen = match('RPAREN')

        // Check for indented call arguments after `)` + NEWLINE + INDENT
        if (check('NEWLINE')) {
          let look = 1
          while (peek(look).kind === 'NEWLINE') look++
          if (peek(look).kind === 'INDENT') {
            skipNewlines()
            advance() // INDENT
            style = args.length === 0 ? 'indented-all' : 'indented-trailing'
            skipNewlines()
            while (!check('DEDENT') && !check('EOF')) {
              args.push(parseExpression())
              if (check('NEWLINE')) advance()
              skipNewlines()
            }
            match('DEDENT')
          }
        }

        let endsScope: string | undefined
        let endsSpan: SourceSpan | undefined
        if (match('IDENT', 'ends')) {
          const sTok = expectIdent('ends scope')
          endsScope = sTok.value
          endsSpan = sTok.span
        }

        const endPos = endsSpan
          ? endsSpan.end
          : style !== 'inline'
            ? peek(-1).span.end
            : rparen
              ? rparen.span.end
              : lparen.span.end

        expr = {
          kind: 'CallExpr',
          callee: expr,
          args,
          endsScope,
          endsSpan,
          style,
          span: { start: expr.span.start, end: endPos },
        }
      } else {
        break
      }
    }

    return expr
  }

  const parsePrimary = (): ExprNode => {
    const tok = peek()

    // await expr
    if (tok.kind === 'IDENT' && tok.value === 'await') {
      advance()
      const inner = parsePostfixOrPrimary()
      return {
        kind: 'AwaitExpr',
        expr: inner,
        span: { start: tok.span.start, end: inner.span.end },
      }
    }

    // new Callee(args)
    if (tok.kind === 'IDENT' && tok.value === 'new') {
      advance()
      const callee = parsePrimary()
      const args: ExprNode[] = []
      if (match('LPAREN')) {
        while (!check('RPAREN') && !check('EOF')) {
          args.push(parseExpression())
          if (!match('COMMA')) break
        }
        match('RPAREN')
      }
      return {
        kind: 'NewExpr',
        callee,
        args,
        span: { start: tok.span.start, end: peek(-1).span.end },
      }
    }

    // Arrow function: (...) => {}
    if (
      (tok.kind === 'LPAREN' || (tok.kind === 'IDENT' && tok.value === 'async' && peek(1).kind === 'LPAREN')) &&
      isArrowFunctionAhead()
    ) {
      return parseArrowFunction()
    }

    // Parenthesized expression
    if (tok.kind === 'LPAREN') {
      const lp = advance()
      const inner = parseExpression()
      const rp = match('RPAREN')
      return {
        kind: 'RawExpr',
        rawText: sliceSource(lp.span.start.offset, (rp ? rp : peek(-1)).span.end.offset),
        referencedIdents: [],
        span: { start: lp.span.start, end: (rp ? rp : peek(-1)).span.end },
      }
    }

    // Array literal: [] (inline or indented)
    if (tok.kind === 'LBRACKET') {
      const lb = advance()
      const elements: ExprNode[] = []
      while (!check('RBRACKET') && !check('EOF')) {
        elements.push(parseExpression())
        if (!match('COMMA')) break
      }
      const rb = match('RBRACKET')
      if (elements.length === 0 && check('NEWLINE') && peek(1).kind === 'INDENT') {
        advance() // NEWLINE
        advance() // INDENT
        skipNewlines()
        while (!check('DEDENT') && !check('EOF')) {
          elements.push(parseExpression())
          if (check('NEWLINE')) advance()
          skipNewlines()
        }
        match('DEDENT')
        return {
          kind: 'ArrayLiteralExpr',
          elements,
          style: 'indented',
          span: { start: lb.span.start, end: peek(-1).span.end },
        }
      }
      return {
        kind: 'ArrayLiteralExpr',
        elements,
        style: 'inline',
        span: { start: lb.span.start, end: (rb ? rb : peek(-1)).span.end },
      }
    }

    // Object literal: {} (inline or indented)
    if (tok.kind === 'LBRACE') {
      const lb = advance()
      const properties: Array<{ key: string; keySpan: SourceSpan; value: ExprNode; span: SourceSpan }> = []
      while (!check('RBRACE') && !check('EOF')) {
        const keyTok = peek()
        if (keyTok.kind === 'IDENT' || keyTok.kind === 'STRING') {
          advance()
          if (match('COLON')) {
            const val = parseExpression()
            properties.push({
              key: keyTok.value,
              keySpan: keyTok.span,
              value: val,
              span: { start: keyTok.span.start, end: val.span.end },
            })
          }
        } else {
          break
        }
        if (!match('COMMA')) break
      }
      const rb = match('RBRACE')
      if (properties.length === 0 && check('NEWLINE') && peek(1).kind === 'INDENT') {
        advance() // NEWLINE
        advance() // INDENT
        skipNewlines()
        while (!check('DEDENT') && !check('EOF')) {
          const keyTok = expectIdent('object key')
          match('COLON')
          const val = parseExpression()
          properties.push({
            key: keyTok.value,
            keySpan: keyTok.span,
            value: val,
            span: { start: keyTok.span.start, end: val.span.end },
          })
          if (check('NEWLINE')) advance()
          skipNewlines()
        }
        match('DEDENT')
        return {
          kind: 'ObjectLiteralExpr',
          properties,
          style: 'indented',
          span: { start: lb.span.start, end: peek(-1).span.end },
        }
      }
      return {
        kind: 'ObjectLiteralExpr',
        properties,
        style: 'inline',
        span: { start: lb.span.start, end: (rb ? rb : peek(-1)).span.end },
      }
    }

    // Literals
    if (tok.kind === 'NUMBER' || tok.kind === 'STRING' || tok.kind === 'TEMPLATE') {
      advance()
      return { kind: 'LiteralExpr', raw: tok.value, span: tok.span }
    }

    // Unary operator (!x, -x)
    if (tok.kind === 'OPERATOR' && (tok.value === '!' || tok.value === '-' || tok.value === '+')) {
      advance()
      const inner = parsePostfixOrPrimary()
      const idents: Array<{ name: string; span: SourceSpan }> = []
      collectIdentsFromExpr(inner, idents)
      return {
        kind: 'RawExpr',
        rawText: sliceSource(tok.span.start.offset, inner.span.end.offset),
        referencedIdents: idents,
        span: { start: tok.span.start, end: inner.span.end },
      }
    }

    // Identifier
    if (tok.kind === 'IDENT') {
      advance()
      return { kind: 'IdentifierExpr', name: tok.value, span: tok.span }
    }

    // Fallback error recovery
    pushDiag('DPLX2003', `Unexpected token '${tok.value || tok.kind}' in expression.`, tok.span)
    advance()
    return { kind: 'LiteralExpr', raw: 'undefined', span: tok.span }
  }

  const isArrowFunctionAhead = (): boolean => {
    let scan = 0
    if (peek(scan).kind === 'IDENT' && peek(scan).value === 'async') scan++
    if (peek(scan).kind !== 'LPAREN') return false
    let depth = 0
    while (peek(scan).kind !== 'EOF') {
      const k = peek(scan).kind
      if (k === 'LPAREN') depth++
      else if (k === 'RPAREN') {
        depth--
        if (depth === 0) {
          return peek(scan + 1).kind === 'ARROW'
        }
      }
      scan++
    }
    return false
  }

  const parseArrowFunction = (): ExprNode => {
    const startPos = peek().span.start
    let isAsync = false
    if (match('IDENT', 'async')) isAsync = true
    const params = parseInlineParams()
    match('ARROW')
    match('LBRACE')
    match('RBRACE')
    const meta: {
      params: ParamNode[]
      returnTypeText?: string
      todoTask?: TaskExprNode
      argTodos: TaskTarget[]
      completes: TaskTarget[]
      guards: TaskTarget[]
      scopeDirective?: ScopeDirective
      stepsBlock?: StepsBlock
      endsScope?: string
      endsSpan?: SourceSpan
    } = {
      params,
      argTodos: [],
      completes: [],
      guards: [],
    }
    parseTrailingTaskModifiers(meta)
    match('NEWLINE')
    const { isExtended, body } = parseFunctionBodyOrExtended(meta)
    return {
      kind: 'ArrowFunctionExpr',
      isAsync,
      isExtended,
      params: meta.params,
      returnTypeText: meta.returnTypeText,
      todoTask: meta.todoTask,
      argTodos: meta.argTodos,
      completes: meta.completes,
      guards: meta.guards,
      scopeDirective: meta.scopeDirective,
      stepsBlock: meta.stepsBlock,
      endsScope: meta.endsScope,
      body,
      span: { start: startPos, end: body.span.end },
    }
  }

  // ============================================================================
  // Program entry
  // ============================================================================
  skipNewlines()
  let scopeDirective: ScopeDirective | undefined
  if (check('IDENT', 'scope')) {
    const sTok = advance()
    const nameTok = expectIdent('file scope name')
    scopeDirective = { scopeName: nameTok.value, nameSpan: nameTok.span, span: { start: sTok.span.start, end: nameTok.span.end } }
    match('NEWLINE')
    skipNewlines()
  }

  const statements: StatementNode[] = []
  while (!check('EOF')) {
    statements.push(parseStatement())
    skipNewlines()
  }

  const program: ProgramNode = {
    kind: 'Program',
    scopeDirective,
    statements,
    span: {
      start: { line: 0, column: 0, offset: 0 },
      end: peek().span.end,
    },
  }

  return { program, diagnostics }
}

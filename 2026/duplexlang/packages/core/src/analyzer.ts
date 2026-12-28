import {
  BlockNode,
  ClassDeclNode,
  Diagnostic,
  ExprNode,
  FunctionDeclNode,
  IfStmtNode,
  ProgramNode,
  SourceSpan,
  StatementNode,
  StepsBlock,
  TaskExprNode,
  TaskTarget,
} from './types'

export type TaskFormula =
  | { kind: 'true' }
  | { kind: 'ref'; name: string }
  | { kind: 'and'; left: TaskFormula; right: TaskFormula }
  | { kind: 'or'; left: TaskFormula; right: TaskFormula }

export interface ResourceState {
  origin: string
  formula: TaskFormula
  consumed: boolean
  completedTasks: Set<string>
  declSpan: SourceSpan
}

export interface CallableSig {
  name: string
  span: SourceSpan
  params: Array<{ name: string; doneTask?: TaskExprNode }>
  todoTask?: TaskExprNode
  argTodos: TaskTarget[]
  completes: TaskTarget[]
  guards: TaskTarget[]
  scopeName?: string
  endsScope?: string
}

export interface SymbolDef {
  name: string
  kind: 'function' | 'class' | 'method' | 'property' | 'variable' | 'type' | 'interface' | 'task' | 'scope' | 'step'
  span: SourceSpan
}

export interface HoverRecord {
  span: SourceSpan
  markdown: string
}

export interface AnalysisResult {
  diagnostics: Diagnostic[]
  definitions: SymbolDef[]
  hovers: HoverRecord[]
}

export function astToFormula(node: TaskExprNode): TaskFormula {
  switch (node.kind) {
    case 'TaskRef':
      return { kind: 'ref', name: node.name }
    case 'TaskAnd':
      return simplifyFormula({ kind: 'and', left: astToFormula(node.left), right: astToFormula(node.right) })
    case 'TaskOr':
      return simplifyFormula({ kind: 'or', left: astToFormula(node.left), right: astToFormula(node.right) })
    case 'TaskGroup':
      return astToFormula(node.inner)
  }
}

export function simplifyFormula(f: TaskFormula): TaskFormula {
  if (f.kind === 'and') {
    const l = simplifyFormula(f.left)
    const r = simplifyFormula(f.right)
    if (l.kind === 'true') return r
    if (r.kind === 'true') return l
    return { kind: 'and', left: l, right: r }
  }
  if (f.kind === 'or') {
    const l = simplifyFormula(f.left)
    const r = simplifyFormula(f.right)
    if (l.kind === 'true' || r.kind === 'true') return { kind: 'true' }
    return { kind: 'or', left: l, right: r }
  }
  return f
}

export function completeTaskInFormula(f: TaskFormula, taskName: string): TaskFormula {
  switch (f.kind) {
    case 'true':
      return f
    case 'ref':
      return f.name === taskName ? { kind: 'true' } : f
    case 'and':
      return simplifyFormula({
        kind: 'and',
        left: completeTaskInFormula(f.left, taskName),
        right: completeTaskInFormula(f.right, taskName),
      })
    case 'or':
      return simplifyFormula({
        kind: 'or',
        left: completeTaskInFormula(f.left, taskName),
        right: completeTaskInFormula(f.right, taskName),
      })
  }
}

export function formulaToString(f: TaskFormula): string {
  switch (f.kind) {
    case 'true':
      return 'Done'
    case 'ref':
      return f.name
    case 'and':
      return `(${formulaToString(f.left)} & ${formulaToString(f.right)})`
    case 'or':
      return `(${formulaToString(f.left)} | ${formulaToString(f.right)})`
  }
}

function extractTaskNames(node: TaskExprNode, out: string[] = []): string[] {
  if (node.kind === 'TaskRef') out.push(node.name)
  else if (node.kind === 'TaskAnd' || node.kind === 'TaskOr') {
    extractTaskNames(node.left, out)
    extractTaskNames(node.right, out)
  } else if (node.kind === 'TaskGroup') {
    extractTaskNames(node.inner, out)
  }
  return out
}

interface Env {
  resources: Map<string, ResourceState>
  arrays: Map<string, ResourceState[]>
  outerVars: Set<string>
  varClassTypes: Map<string, string>
}

function cloneEnv(env: Env): Env {
  const resources = new Map<string, ResourceState>()
  for (const [k, v] of env.resources.entries()) {
    resources.set(k, {
      ...v,
      completedTasks: new Set(v.completedTasks),
    })
  }
  const arrays = new Map<string, ResourceState[]>()
  for (const [k, arr] of env.arrays.entries()) {
    arrays.set(
      k,
      arr.map((item) => ({ ...item, completedTasks: new Set(item.completedTasks) }))
    )
  }
  return {
    resources,
    arrays,
    outerVars: new Set(env.outerVars),
    varClassTypes: new Map(env.varClassTypes),
  }
}

export function analyzeProgram(program: ProgramNode, fileName = 'module.dplx'): AnalysisResult {
  const diagnostics: Diagnostic[] = []
  const definitions: SymbolDef[] = []
  const hovers: HoverRecord[] = []
  const callables = new Map<string, CallableSig>()
  const methodCallables = new Map<string, CallableSig>()
  const classMethodCallables = new Map<string, Map<string, CallableSig>>()
  const constructorCallables = new Map<string, CallableSig>()

  const seenDiags = new Set<string>()
  const functionDecls = new Map<string, FunctionDeclNode>()

  const pushDiag = (
    code: string,
    message: string,
    span: SourceSpan,
    severity: Diagnostic['severity'] = 'error'
  ): void => {
    const key = `${code}:${span.start.offset}:${span.end.offset}`
    if (seenDiags.has(key)) return
    seenDiags.add(key)
    diagnostics.push({ code, message, severity, source: 'analyzer', span })
  }

  const registerTaskDefs = (expr?: TaskExprNode): void => {
    if (!expr) return
    if (expr.kind === 'TaskRef') {
      definitions.push({ name: expr.name, kind: 'task', span: expr.span })
    } else if (expr.kind === 'TaskAnd' || expr.kind === 'TaskOr') {
      registerTaskDefs(expr.left)
      registerTaskDefs(expr.right)
    } else if (expr.kind === 'TaskGroup') {
      registerTaskDefs(expr.inner)
    }
  }

  // Pass 1: Collect top-level declarations & callable signatures
  if (program.scopeDirective && program.scopeDirective.scopeName !== 'none') {
    definitions.push({
      name: program.scopeDirective.scopeName,
      kind: 'scope',
      span: program.scopeDirective.nameSpan ?? program.scopeDirective.span,
    })
  }
  for (const stmt of program.statements) {
    if (stmt.kind === 'FunctionDecl') {
      functionDecls.set(stmt.name, stmt)
      definitions.push({ name: stmt.name, kind: 'function', span: stmt.nameSpan })
      registerTaskDefs(stmt.todoTask)
      for (const p of stmt.params) registerTaskDefs(p.doneTask)
      for (const t of stmt.argTodos) registerTaskDefs(t.taskExpr)
      for (const c of stmt.completes) registerTaskDefs(c.taskExpr)
      for (const g of stmt.guards) registerTaskDefs(g.taskExpr)
      if (stmt.scopeDirective && stmt.scopeDirective.scopeName !== 'none') {
        definitions.push({
          name: stmt.scopeDirective.scopeName,
          kind: 'scope',
          span: stmt.scopeDirective.nameSpan ?? stmt.scopeDirective.span,
        })
      }
      callables.set(stmt.name, {
        name: stmt.name,
        span: stmt.nameSpan,
        params: stmt.params.map((p) => ({ name: p.name, doneTask: p.doneTask })),
        todoTask: stmt.todoTask,
        argTodos: stmt.argTodos,
        completes: stmt.completes,
        guards: stmt.guards,
        scopeName: stmt.scopeDirective?.scopeName ?? program.scopeDirective?.scopeName,
        endsScope: stmt.endsScope,
      })
    } else if (stmt.kind === 'ClassDecl') {
      definitions.push({ name: stmt.name, kind: 'class', span: stmt.nameSpan })
      const clsMethods = new Map<string, CallableSig>()
      classMethodCallables.set(stmt.name, clsMethods)
      for (const m of stmt.members) {
        if (m.kind === 'constructor') {
          registerTaskDefs(m.todoTask)
          for (const p of m.params ?? []) registerTaskDefs(p.doneTask)
          for (const t of m.argTodos ?? []) registerTaskDefs(t.taskExpr)
          for (const c of m.completes ?? []) registerTaskDefs(c.taskExpr)
          for (const g of m.guards ?? []) registerTaskDefs(g.taskExpr)
          constructorCallables.set(stmt.name, {
            name: stmt.name,
            span: m.nameSpan,
            params: (m.params ?? []).map((p) => ({ name: p.name, doneTask: p.doneTask })),
            todoTask: m.todoTask,
            argTodos: m.argTodos ?? [],
            completes: m.completes ?? [],
            guards: m.guards ?? [],
          })
        } else if (m.kind === 'method') {
          definitions.push({ name: m.name, kind: 'method', span: m.nameSpan })
          registerTaskDefs(m.todoTask)
          for (const p of m.params ?? []) registerTaskDefs(p.doneTask)
          for (const t of m.argTodos ?? []) registerTaskDefs(t.taskExpr)
          for (const c of m.completes ?? []) registerTaskDefs(c.taskExpr)
          for (const g of m.guards ?? []) registerTaskDefs(g.taskExpr)
          const sig: CallableSig = {
            name: m.name,
            span: m.nameSpan,
            params: (m.params ?? []).map((p) => ({ name: p.name, doneTask: p.doneTask })),
            todoTask: m.todoTask,
            argTodos: m.argTodos ?? [],
            completes: m.completes ?? [],
            guards: m.guards ?? [],
          }
          clsMethods.set(m.name, sig)
          methodCallables.set(m.name, sig)
        } else if (m.kind === 'property') {
          definitions.push({ name: m.name, kind: 'property', span: m.nameSpan })
        }
      }
    } else if (stmt.kind === 'TypeAliasDecl') {
      definitions.push({ name: stmt.name, kind: 'type', span: stmt.nameSpan })
    } else if (stmt.kind === 'InterfaceDecl') {
      definitions.push({ name: stmt.name, kind: 'interface', span: stmt.nameSpan })
    } else if (stmt.kind === 'VarDecl') {
      definitions.push({ name: stmt.name, kind: 'variable', span: stmt.nameSpan })
    }
  }

  const recordHover = (span: SourceSpan, state: ResourceState, scopeName?: string): void => {
    const scopeLine = scopeName ? `\n- **Scope**: \`${scopeName}\`` : ''
    const status = state.consumed ? 'Completed (Done)' : `Todo: \`${formulaToString(state.formula)}\``
    hovers.push({
      span,
      markdown: `**Task Status**\n- **State**: ${status}\n- **Origin**: \`${state.origin}\`${scopeLine}`,
    })
  }

  const getCalleeSig = (callee: ExprNode, env: Env): CallableSig | undefined => {
    if (callee.kind === 'IdentifierExpr') {
      return callables.get(callee.name)
    }
    if (callee.kind === 'MemberExpr') {
      if (callee.object.kind === 'IdentifierExpr') {
        const clsName = env.varClassTypes.get(callee.object.name)
        if (clsName) {
          const clsSig = classMethodCallables.get(clsName)?.get(callee.property)
          if (clsSig) return clsSig
        }
      }
      return methodCallables.get(callee.property)
    }
    return undefined
  }

  const isLoopStep = (stepsBlock: StepsBlock | undefined, label: string | undefined): boolean => {
    if (!stepsBlock || !label) return false
    for (const p of stepsBlock.paths) {
      for (const item of p.items) {
        if (item.name === label && item.isLoop) return true
      }
    }
    return false
  }

  const checkUnconsumedOnExit = (env: Env, exitSpan: SourceSpan, returnedVar?: string): void => {
    for (const [varName, st] of env.resources.entries()) {
      if (varName === returnedVar) continue
      if (!st.consumed) {
        pushDiag(
          'DPLX3001',
          `Unconsumed task '${formulaToString(st.formula)}' on variable '${varName}' (origin ${st.origin}).`,
          exitSpan
        )
      }
    }
    for (const [arrName, items] of env.arrays.entries()) {
      const remaining = items.filter((it) => !it.consumed)
      if (remaining.length > 0) {
        pushDiag(
          'DPLX3002',
          `Array '${arrName}' still contains ${remaining.length} unconsumed task(s).`,
          exitSpan
        )
      }
    }
  }

  const applyCallEffects = (
    call: Extract<ExprNode, { kind: 'CallExpr' }>,
    env: Env,
    scopeName?: string
  ): TaskExprNode | undefined => {
    const sig = getCalleeSig(call.callee, env)

    // Handle array.push(expr)
    if (
      call.callee.kind === 'MemberExpr' &&
      call.callee.property === 'push' &&
      call.callee.object.kind === 'IdentifierExpr' &&
      call.args.length > 0
    ) {
      const arrName = call.callee.object.name
      const arg = call.args[0]
      if (arg.kind === 'CallExpr') {
        const todo = applyCallEffects(arg, env, scopeName)
        if (todo) {
          const list = env.arrays.get(arrName) ?? []
          list.push({
            origin: `${fileName}:${arg.span.start.line + 1}:${arg.span.start.column + 1}`,
            formula: astToFormula(todo),
            consumed: false,
            completedTasks: new Set(),
            declSpan: arg.span,
          })
          env.arrays.set(arrName, list)
        }
      } else if (arg.kind === 'IdentifierExpr') {
        const st = env.resources.get(arg.name)
        if (st) {
          const list = env.arrays.get(arrName) ?? []
          list.push(st)
          env.arrays.set(arrName, list)
          env.resources.delete(arg.name)
        }
      }
      return undefined
    }

    // Handle array.pop() -> returns an item from array if tracked
    if (
      call.callee.kind === 'MemberExpr' &&
      call.callee.property === 'pop' &&
      call.callee.object.kind === 'IdentifierExpr'
    ) {
      const arrName = call.callee.object.name
      const list = env.arrays.get(arrName)
      if (list && list.length > 0) {
        const popped = list.pop()!
        // Caller will receive it; if ignored, leak check catches it if assigned
        return { kind: 'TaskRef', name: formulaToString(popped.formula), span: call.span }
      }
    }

    // Check use-after-complete & done preconditions on arguments
    for (let i = 0; i < call.args.length; i++) {
      const arg = call.args[i]
      if (arg.kind === 'CallExpr') {
        applyCallEffects(arg, env, scopeName)
      } else if (arg.kind === 'ArrowFunctionExpr') {
        // Analyze each callback independently against the registration-time environment
        const cbEnv = cloneEnv(env)
        const cbScope = arg.scopeDirective?.scopeName ?? scopeName
        const cbRes = analyzeBlock(arg.body, cbEnv, {
          scopeName: cbScope,
          stepsBlock: arg.stepsBlock,
          declaredTodo: arg.todoTask,
        })
        if (!cbRes.terminated) {
          // Check resources/arrays created locally inside this callback
          for (const [varName, st] of cbEnv.resources.entries()) {
            if (!env.resources.has(varName) && !st.consumed) {
              pushDiag(
                'DPLX3001',
                `Unconsumed task '${formulaToString(st.formula)}' on variable '${varName}' (origin ${st.origin}).`,
                arg.body.span
              )
            }
          }
          for (const [arrName, items] of cbEnv.arrays.entries()) {
            if (!env.arrays.has(arrName)) {
              const remaining = items.filter((it) => !it.consumed)
              if (remaining.length > 0) {
                pushDiag(
                  'DPLX3002',
                  `Array '${arrName}' still contains ${remaining.length} unconsumed task(s).`,
                  arg.body.span
                )
              }
            }
          }
        }
      } else if (arg.kind === 'IdentifierExpr') {
        const st = env.resources.get(arg.name)
        const isGuardCall = sig && sig.guards.length > 0
        if (st) {
          recordHover(arg.span, st, scopeName)
          const isCompletesTarget =
            sig &&
            sig.completes.some((c) => c.varName === arg.name || (sig.completes.length === 1 && !c.varName && call.args.length === 1))
          if (st.consumed && !isGuardCall && !isCompletesTarget) {
            pushDiag(
              'DPLX3003',
              `Use-after-complete: '${arg.name}' has already completed its task.`,
              arg.span
            )
          }
          if (sig && sig.params[i]?.doneTask) {
            const reqNames = extractTaskNames(sig.params[i].doneTask!)
            for (const req of reqNames) {
              if (!st.completedTasks.has(req)) {
                pushDiag(
                  'DPLX3004',
                  `Precondition 'done ${req}' is not satisfied for '${arg.name}'.`,
                  arg.span
                )
              }
            }
          }
        }
      }
    }

    if (call.endsScope && call.endsSpan) {
      definitions.push({ name: call.endsScope, kind: 'scope', span: call.endsSpan })
    }

    if (!sig) return undefined

    // Apply completes on receiver (`this`) for method calls
    if (call.callee.kind === 'MemberExpr' && call.callee.object.kind === 'IdentifierExpr') {
      const recvName = call.callee.object.name
      const st = env.resources.get(recvName)
      const recvCompletes = sig.completes.filter((c) => !c.varName || c.varName === 'this')
      if (st && recvCompletes.length > 0) {
        recordHover(call.callee.object.span, st, scopeName)
        applyCompletesToResource(recvName, st, recvCompletes, call.span)
      }
    }

    // Apply completes on arguments
    if (sig.completes.length > 0 && call.args.length > 0) {
      for (const comp of sig.completes) {
        if (comp.varName === 'this') continue
        let targetArgIdx = 0
        if (comp.varName) {
          const foundIdx = sig.params.findIndex((p) => p.name === comp.varName)
          if (foundIdx < 0) continue
          targetArgIdx = foundIdx
        }
        const argExpr = call.args[targetArgIdx]
        if (argExpr && argExpr.kind === 'IdentifierExpr') {
          const st = env.resources.get(argExpr.name)
          if (st) {
            applyCompletesToResource(argExpr.name, st, [comp], call.span)
          }
        }
      }
    }

    // Apply mutable argTodos on receiver (`this`) and arguments
    if (sig.argTodos.length > 0) {
      for (const at of sig.argTodos) {
        if (at.varName === 'this' && call.callee.kind === 'MemberExpr' && call.callee.object.kind === 'IdentifierExpr') {
          const recvName = call.callee.object.name
          applyArgTodoToResource(recvName, at, call.callee.object.span, call.span, env, scopeName)
        } else if (at.varName) {
          const foundIdx = sig.params.findIndex((p) => p.name === at.varName)
          if (foundIdx >= 0) {
            const argExpr = call.args[foundIdx]
            if (argExpr && argExpr.kind === 'IdentifierExpr') {
              applyArgTodoToResource(argExpr.name, at, argExpr.span, call.span, env, scopeName)
            }
          }
        }
      }
    }

    return sig.todoTask
  }

  const applyArgTodoToResource = (
    varName: string,
    target: TaskTarget,
    varSpan: SourceSpan,
    callSpan: SourceSpan,
    env: Env,
    scopeName?: string
  ): void => {
    const existing = env.resources.get(varName)
    if (existing && !existing.consumed) {
      pushDiag(
        'DPLX3007',
        `Overwrite leak: variable '${varName}' has an unconsumed task '${formulaToString(existing.formula)}'.`,
        callSpan
      )
      return
    }
    const origin = `${fileName}:${callSpan.start.line + 1}:${callSpan.start.column + 1}`
    const prevCompleted = existing ? new Set(existing.completedTasks) : new Set<string>()
    const nextState: ResourceState = {
      origin,
      formula: astToFormula(target.taskExpr),
      consumed: false,
      completedTasks: prevCompleted,
      declSpan: varSpan,
    }
    env.resources.set(varName, nextState)
    recordHover(varSpan, nextState, scopeName)
  }

  const applyCompletesToResource = (
    varName: string,
    st: ResourceState,
    targets: TaskTarget[],
    span: SourceSpan
  ): void => {
    if (st.consumed) {
      pushDiag(
        'DPLX3005',
        `Double-complete: task on '${varName}' has already been completed.`,
        span
      )
      return
    }
    for (const t of targets) {
      const names = extractTaskNames(t.taskExpr)
      for (const n of names) {
        st.formula = completeTaskInFormula(st.formula, n)
        st.completedTasks.add(n)
      }
    }
    if (st.formula.kind === 'true') {
      st.consumed = true
    }
  }

  const evalExprForTodo = (
    expr: ExprNode,
    env: Env,
    scopeName?: string
  ): { todo: TaskExprNode; inheritedCompleted: Set<string>; className?: string } | undefined => {
    if (expr.kind === 'NewExpr') {
      if (expr.callee.kind === 'IdentifierExpr') {
        const clsName = expr.callee.name
        const ctorSig = constructorCallables.get(clsName)
        if (ctorSig) {
          const thisTodo = ctorSig.argTodos.find((t) => !t.varName || t.varName === 'this')?.taskExpr ?? ctorSig.todoTask
          if (thisTodo) {
            return { todo: thisTodo, inheritedCompleted: new Set(), className: clsName }
          }
        }
      }
      return undefined
    }
    if (expr.kind === 'CallExpr') {
      const inherited = new Set<string>()
      for (const a of expr.args) {
        if (a.kind === 'IdentifierExpr') {
          const st = env.resources.get(a.name)
          if (st) {
            for (const c of st.completedTasks) inherited.add(c)
          }
        }
      }
      const todo = applyCallEffects(expr, env, scopeName)
      for (const a of expr.args) {
        if (a.kind === 'IdentifierExpr') {
          const st = env.resources.get(a.name)
          if (st) {
            for (const c of st.completedTasks) inherited.add(c)
          }
        }
      }
      return todo ? { todo, inheritedCompleted: inherited } : undefined
    }
    if (expr.kind === 'AwaitExpr') {
      return evalExprForTodo(expr.expr, env, scopeName)
    }
    if (expr.kind === 'IdentifierExpr') {
      const st = env.resources.get(expr.name)
      if (st) recordHover(expr.span, st, scopeName)
    }
    return undefined
  }

  type BlockInfo = {
    calls: Set<string>
    refs: Set<string>
    assigns: Set<string>
    stepIfs: IfStmtNode[]
    hasStepIf: boolean
  }

  const collectExprInfo = (expr: ExprNode | undefined, info: BlockInfo): void => {
    if (!expr) return
    switch (expr.kind) {
      case 'IdentifierExpr':
        info.refs.add(expr.name)
        break
      case 'CallExpr':
        if (expr.callee.kind === 'IdentifierExpr') {
          info.calls.add(expr.callee.name)
        }
        collectExprInfo(expr.callee, info)
        for (const a of expr.args) collectExprInfo(a, info)
        break
      case 'MemberExpr':
        collectExprInfo(expr.object, info)
        break
      case 'AssignExpr':
        if (expr.target.kind === 'IdentifierExpr') {
          info.assigns.add(expr.target.name)
          info.refs.add(expr.target.name)
        }
        collectExprInfo(expr.target, info)
        collectExprInfo(expr.value, info)
        break
      case 'AwaitExpr':
        collectExprInfo(expr.expr, info)
        break
      case 'NewExpr':
        collectExprInfo(expr.callee, info)
        for (const a of expr.args) collectExprInfo(a, info)
        break
      case 'ArrayLiteralExpr':
        for (const el of expr.elements) collectExprInfo(el, info)
        break
      case 'ObjectLiteralExpr':
        for (const p of expr.properties) collectExprInfo(p.value, info)
        break
      case 'ArrowFunctionExpr':
        collectBlockInfo(expr.body, info)
        break
      case 'RawExpr':
        for (const id of expr.referencedIdents) info.refs.add(id.name)
        break
    }
  }

  const collectIfInfo = (ifNode: IfStmtNode, info: BlockInfo): void => {
    if (ifNode.stepLabel) {
      info.hasStepIf = true
      info.stepIfs.push(ifNode)
    }
    if (ifNode.conditionExpr) collectExprInfo(ifNode.conditionExpr, info)
    const idMatches = ifNode.conditionText.match(/\b[a-zA-Z_$][a-zA-Z0-9_$]*\b/g)
    if (idMatches) {
      for (const m of idMatches) info.refs.add(m)
    }
    collectBlockInfo(ifNode.thenBlock, info)
    if (ifNode.elseBranch) {
      if ('kind' in ifNode.elseBranch && ifNode.elseBranch.kind === 'IfStmt') {
        collectIfInfo(ifNode.elseBranch, info)
      } else {
        collectBlockInfo(ifNode.elseBranch as BlockNode, info)
      }
    }
  }

  const collectBlockInfo = (block: BlockNode, info: BlockInfo): void => {
    for (const stmt of block.statements) {
      switch (stmt.kind) {
        case 'VarDecl':
          collectExprInfo(stmt.init, info)
          break
        case 'ExprStmt':
          collectExprInfo(stmt.expr, info)
          break
        case 'IfStmt':
          collectIfInfo(stmt, info)
          break
        case 'ForStmt': {
          const idMatches = stmt.headerText.match(/\b[a-zA-Z_$][a-zA-Z0-9_$]*\b/g)
          if (idMatches) {
            for (const m of idMatches) info.refs.add(m)
          }
          collectBlockInfo(stmt.body, info)
          break
        }
        case 'EndsStmt':
          if (stmt.body) collectBlockInfo(stmt.body, info)
          if (stmt.callExpr) collectExprInfo(stmt.callExpr, info)
          break
        case 'ReturnStmt':
        case 'ThrowStmt':
          collectExprInfo(stmt.expr, info)
          break
      }
    }
  }

  const getExprEndsScope = (expr: ExprNode, currentEnv?: Env): string | undefined => {
    if (expr.kind === 'CallExpr') {
      if (expr.endsScope) return expr.endsScope
      const sig = currentEnv
        ? getCalleeSig(expr.callee, currentEnv)
        : expr.callee.kind === 'IdentifierExpr'
          ? callables.get(expr.callee.name)
          : expr.callee.kind === 'MemberExpr'
            ? methodCallables.get(expr.callee.property)
            : undefined
      if (sig?.endsScope) return sig.endsScope
    } else if (expr.kind === 'AwaitExpr') {
      return getExprEndsScope(expr.expr, currentEnv)
    }
    return undefined
  }

  const exprContainsNestedEnds = (expr: ExprNode | undefined): boolean => {
    if (!expr) return false
    if (getExprEndsScope(expr)) return true
    if (expr.kind === 'CallExpr') {
      if (exprContainsNestedEnds(expr.callee)) return true
      return expr.args.some((a) => exprContainsNestedEnds(a))
    }
    if (expr.kind === 'ArrowFunctionExpr') {
      return blockContainsEnds(expr.body)
    }
    if (expr.kind === 'AwaitExpr') {
      return exprContainsNestedEnds(expr.expr)
    }
    if (expr.kind === 'AssignExpr') {
      return exprContainsNestedEnds(expr.value)
    }
    return false
  }

  const ifContainsEnds = (ifNode: IfStmtNode): boolean => {
    if (blockContainsEnds(ifNode.thenBlock)) return true
    if (ifNode.elseBranch) {
      if ('kind' in ifNode.elseBranch && ifNode.elseBranch.kind === 'IfStmt') {
        return ifContainsEnds(ifNode.elseBranch)
      }
      return blockContainsEnds(ifNode.elseBranch as BlockNode)
    }
    return false
  }

  const blockContainsEnds = (block: BlockNode): boolean => {
    for (const stmt of block.statements) {
      if (stmt.kind === 'EndsStmt') return true
      if (stmt.kind === 'ExprStmt' && exprContainsNestedEnds(stmt.expr)) return true
      if (stmt.kind === 'VarDecl' && exprContainsNestedEnds(stmt.init)) return true
      if (stmt.kind === 'IfStmt' && ifContainsEnds(stmt)) return true
      if (stmt.kind === 'ForStmt' && blockContainsEnds(stmt.body)) return true
    }
    return false
  }

  const fnInfos = new Map<string, BlockInfo>()
  for (const [fnName, fnNode] of functionDecls.entries()) {
    const info: BlockInfo = {
      calls: new Set(),
      refs: new Set(),
      assigns: new Set(),
      stepIfs: [],
      hasStepIf: false,
    }
    collectBlockInfo(fnNode.body, info)
    fnInfos.set(fnName, info)
  }

  const fnScopes = new Map<string, Set<string>>()
  const stepsCoveredFns = new Set<string>()
  const stepsScopes: Array<{
    rootFn: FunctionDeclNode
    rootScope: string
    reachableFns: Set<string>
  }> = []

  const fileScope =
    program.scopeDirective && program.scopeDirective.scopeName !== 'none'
      ? program.scopeDirective.scopeName
      : undefined

  for (const rootFn of functionDecls.values()) {
    const explicitScope = rootFn.scopeDirective?.scopeName ?? fileScope
    if (!explicitScope || explicitScope === 'none') continue

    const reachableFns = new Set<string>([rootFn.name])
    const queue: string[] = [rootFn.name]
    while (queue.length > 0) {
      const curr = queue.shift()!
      const info = fnInfos.get(curr)
      if (!info) continue
      for (const callee of info.calls) {
        const targetFn = functionDecls.get(callee)
        if (!targetFn) continue
        if (targetFn.scopeDirective && targetFn.scopeDirective.scopeName !== explicitScope) {
          continue
        }
        if (!targetFn.scopeDirective) {
          let set = fnScopes.get(callee)
          if (!set) {
            set = new Set<string>()
            fnScopes.set(callee, set)
          }
          set.add(explicitScope)
        }
        if (!reachableFns.has(callee)) {
          reachableFns.add(callee)
          queue.push(callee)
        }
      }
    }

    if (rootFn.stepsBlock) {
      for (const f of reachableFns) stepsCoveredFns.add(f)
      stepsScopes.push({ rootFn, rootScope: explicitScope, reachableFns })
    }
  }

  const analyzeBlock = (
    block: BlockNode,
    env: Env,
    ctx: { scopeName?: string; stepsBlock?: StepsBlock; inLoopStep?: boolean; declaredTodo?: TaskExprNode; skipStepIfs?: boolean }
  ): { terminated: boolean } => {
    for (const stmt of block.statements) {
      const res = analyzeStatement(stmt, env, ctx)
      if (res.terminated) return { terminated: true }
    }
    return { terminated: false }
  }

  const analyzeStatement = (
    stmt: StatementNode,
    env: Env,
    ctx: { scopeName?: string; stepsBlock?: StepsBlock; inLoopStep?: boolean; declaredTodo?: TaskExprNode; skipStepIfs?: boolean }
  ): { terminated: boolean } => {
    switch (stmt.kind) {
      case 'VarDecl': {
        definitions.push({ name: stmt.name, kind: 'variable', span: stmt.nameSpan })
        if (stmt.init) {
          if (stmt.init.kind === 'ArrayLiteralExpr') {
            env.arrays.set(stmt.name, [])
          } else {
            if (stmt.init.kind === 'IdentifierExpr') {
              const srcState = env.resources.get(stmt.init.name)
              if (srcState && !srcState.consumed) {
                pushDiag(
                  'DPLX3010',
                  `Alias leak: cannot alias variable '${stmt.init.name}' while it holds an unconsumed task '${formulaToString(srcState.formula)}'.`,
                  stmt.span
                )
              }
            }
            if (stmt.init.kind === 'NewExpr' && stmt.init.callee.kind === 'IdentifierExpr') {
              env.varClassTypes.set(stmt.name, stmt.init.callee.name)
            } else if (stmt.typeText) {
              const trimmedType = stmt.typeText.trim()
              if (classMethodCallables.has(trimmedType)) {
                env.varClassTypes.set(stmt.name, trimmedType)
              }
            }
            const todoRes = evalExprForTodo(stmt.init, env, ctx.scopeName)
            if (todoRes) {
              if (todoRes.className) env.varClassTypes.set(stmt.name, todoRes.className)
              const origin = `${fileName}:${stmt.span.start.line + 1}:${stmt.span.start.column + 1}`
              const st: ResourceState = {
                origin,
                formula: astToFormula(todoRes.todo),
                consumed: false,
                completedTasks: todoRes.inheritedCompleted,
                declSpan: stmt.nameSpan,
              }
              env.resources.set(stmt.name, st)
              recordHover(stmt.nameSpan, st, ctx.scopeName)
            }
          }
        }
        return { terminated: false }
      }

      case 'ExprStmt': {
        if (stmt.expr.kind === 'AssignExpr') {
          const target = stmt.expr.target
          const valTodo = evalExprForTodo(stmt.expr.value, env, ctx.scopeName)
          if (target.kind === 'IdentifierExpr') {
            const existing = env.resources.get(target.name)
            if (ctx.inLoopStep && env.outerVars.has(target.name) && valTodo) {
              pushDiag(
                'DPLX3006',
                `Loop overwrite leak: cannot assign new task to outer variable '${target.name}' inside a 'loops' step.`,
                stmt.span
              )
            } else if (existing && !existing.consumed && valTodo) {
              // Check if valTodo came from passing `target` itself (re-initialization pattern like `tex = initTexture(tex)`)
              const isSelfTransform =
                stmt.expr.value.kind === 'CallExpr' &&
                stmt.expr.value.args.some((a) => a.kind === 'IdentifierExpr' && a.name === target.name)
              if (!isSelfTransform) {
                pushDiag(
                  'DPLX3007',
                  `Overwrite leak: variable '${target.name}' has an unconsumed task '${formulaToString(existing.formula)}'.`,
                  stmt.span
                )
              }
            }
            if (valTodo) {
              const origin = `${fileName}:${stmt.span.start.line + 1}:${stmt.span.start.column + 1}`
              const prevCompleted = existing ? new Set(existing.completedTasks) : new Set<string>()
              for (const c of valTodo.inheritedCompleted) prevCompleted.add(c)
              env.resources.set(target.name, {
                origin,
                formula: astToFormula(valTodo.todo),
                consumed: false,
                completedTasks: prevCompleted,
                declSpan: target.span,
              })
            }
          }
        } else {
          evalExprForTodo(stmt.expr, env, ctx.scopeName)
          if (getExprEndsScope(stmt.expr, env)) {
            checkUnconsumedOnExit(env, stmt.expr.span)
            return { terminated: true }
          }
        }
        return { terminated: false }
      }

      case 'IfStmt': {
        return analyzeIf(stmt, env, ctx)
      }

      case 'ForStmt': {
        if (stmt.forKind === 'for-of' && stmt.loopVar) {
          // Simple heuristic: if iterating over a tracked array, mark its items consumed if loop body consumes loopVar
          const bodyEnv = cloneEnv(env)
          const matchArr = Array.from(env.arrays.entries()).find(([k]) => stmt.headerText.includes(k))
          if (matchArr && matchArr[1].length > 0) {
            const rep = matchArr[1][0]
            bodyEnv.resources.set(stmt.loopVar, { ...rep, completedTasks: new Set(rep.completedTasks) })
            analyzeBlock(stmt.body, bodyEnv, ctx)
            const after = bodyEnv.resources.get(stmt.loopVar)
            if (after && after.consumed) {
              for (const item of matchArr[1]) item.consumed = true
            }
          } else {
            analyzeBlock(stmt.body, bodyEnv, ctx)
          }
        } else {
          analyzeBlock(stmt.body, cloneEnv(env), ctx)
        }
        return { terminated: false }
      }

      case 'EndsStmt': {
        definitions.push({ name: stmt.scopeName, kind: 'scope', span: stmt.scopeSpan })
        if (stmt.body) {
          analyzeBlock(stmt.body, env, ctx)
        }
        checkUnconsumedOnExit(env, stmt.span)
        return { terminated: true }
      }

      case 'ReturnStmt': {
        let returnedVar: string | undefined
        if (stmt.expr) {
          if (stmt.expr.kind === 'IdentifierExpr') {
            returnedVar = stmt.expr.name
            const st = env.resources.get(returnedVar)
            if (st && !st.consumed && !ctx.declaredTodo) {
              pushDiag(
                'DPLX3009',
                `Function must explicitly declare 'todo ${formulaToString(st.formula)}' on its return type to delegate an unconsumed task.`,
                stmt.span
              )
            }
          }
          const todoRes = evalExprForTodo(stmt.expr, env, ctx.scopeName)
          if (todoRes && !ctx.declaredTodo) {
            pushDiag(
              'DPLX3009',
              `Function must explicitly declare 'todo ${formulaToString(astToFormula(todoRes.todo))}' on its return type to return a value with an unconsumed task.`,
              stmt.span
            )
          }
        }
        checkUnconsumedOnExit(env, stmt.span, returnedVar)
        return { terminated: true }
      }

      case 'ThrowStmt': {
        evalExprForTodo(stmt.expr, env, ctx.scopeName)
        checkUnconsumedOnExit(env, stmt.span)
        return { terminated: true }
      }

      default:
        return { terminated: false }
    }
  }

  const analyzeIf = (
    stmt: IfStmtNode,
    env: Env,
    ctx: { scopeName?: string; stepsBlock?: StepsBlock; inLoopStep?: boolean; skipStepIfs?: boolean }
  ): { terminated: boolean } => {
    if (ctx.skipStepIfs && stmt.stepLabel) {
      return { terminated: false }
    }
    const thenEnv = cloneEnv(env)
    const elseEnv = cloneEnv(env)

    // Detect `if guardFn(var)` or `if !guardFn(var)` pattern
    const guardMatch = /^(!?)\s*([a-zA-Z_$][a-zA-Z0-9_$]*)\(\s*([a-zA-Z_$][a-zA-Z0-9_$]*)\s*\)$/.exec(
      stmt.conditionText.trim()
    )
    if (guardMatch) {
      const isNegated = guardMatch[1] === '!'
      const fnName = guardMatch[2]
      const argName = guardMatch[3]
      const sig = callables.get(fnName)
      if (sig && sig.guards.length > 0) {
        const markGuarded = (targetEnv: Env): void => {
          const st = targetEnv.resources.get(argName)
          if (st) {
            for (const g of sig.guards) {
              for (const n of extractTaskNames(g.taskExpr)) {
                st.formula = completeTaskInFormula(st.formula, n)
                st.completedTasks.add(n)
              }
            }
            if (st.formula.kind === 'true') st.consumed = true
          }
        }
        if (isNegated) {
          // In `if !isClosed(x)`, the `else` / fallthrough path knows x is closed
          markGuarded(elseEnv)
          // In the `then` branch (which typically returns), treat as guarded
          const stThen = thenEnv.resources.get(argName)
          if (stThen) stThen.consumed = true
        } else {
          // In `if isClosed(x)`, the `then` branch knows x is closed
          markGuarded(thenEnv)
        }
      }
    }

    const inLoop = ctx.inLoopStep || isLoopStep(ctx.stepsBlock, stmt.stepLabel)
    const thenRes = analyzeBlock(stmt.thenBlock, thenEnv, { ...ctx, inLoopStep: inLoop })

    let elseRes = { terminated: false }
    if (stmt.elseBranch) {
      if ('kind' in stmt.elseBranch && stmt.elseBranch.kind === 'IfStmt') {
        elseRes = analyzeIf(stmt.elseBranch, elseEnv, ctx)
      } else {
        elseRes = analyzeBlock(stmt.elseBranch as BlockNode, elseEnv, ctx)
      }
    }

    // Merge environments back into `env`
    if (thenRes.terminated && !elseRes.terminated) {
      env.resources = elseEnv.resources
      env.arrays = elseEnv.arrays
      return { terminated: false }
    }
    if (!thenRes.terminated && elseRes.terminated) {
      env.resources = thenEnv.resources
      env.arrays = thenEnv.arrays
      return { terminated: false }
    }
    if (thenRes.terminated && elseRes.terminated) {
      return { terminated: true }
    }

    // Both branches fall through: check for branch consumption mismatch
    for (const [k, tState] of thenEnv.resources.entries()) {
      const eState = elseEnv.resources.get(k)
      if (eState && tState.consumed !== eState.consumed) {
        pushDiag(
          'DPLX3008',
          `Branch leak: '${k}' is consumed in one branch but not the other.`,
          stmt.span
        )
        // Keep as unconsumed to avoid false use-after-complete
        env.resources.set(k, tState.consumed ? eState : tState)
      } else if (eState) {
        env.resources.set(k, tState)
      }
    }
    return { terminated: false }
  }

  // Pass 2: Analyze function bodies and top-level statements
  const topEnv: Env = { resources: new Map(), arrays: new Map(), outerVars: new Set(), varClassTypes: new Map() }

  for (const stmt of program.statements) {
    if (stmt.kind === 'VarDecl') {
      topEnv.outerVars.add(stmt.name)
      analyzeStatement(stmt, topEnv, { scopeName: program.scopeDirective?.scopeName })
    } else if (stmt.kind === 'FunctionDecl') {
      const fnEnv: Env = {
        resources: new Map(),
        arrays: new Map(),
        outerVars: new Set(topEnv.outerVars),
        varClassTypes: new Map(topEnv.varClassTypes),
      }
      const scopeName = stmt.scopeDirective?.scopeName ?? program.scopeDirective?.scopeName
      const res = analyzeBlock(stmt.body, fnEnv, {
        scopeName,
        stepsBlock: stmt.stepsBlock,
        declaredTodo: stmt.todoTask,
        skipStepIfs: stepsCoveredFns.has(stmt.name),
      })
      // If a scoped setup function delegates lifecycle to callbacks with `ends`, callbacks already checked `ends`
      const hasCallbackEnds = blockContainsEnds(stmt.body)
      if (!res.terminated && !(scopeName && scopeName !== 'none' && hasCallbackEnds)) {
        checkUnconsumedOnExit(fnEnv, stmt.body.span)
      }
    } else if (stmt.kind === 'ClassDecl') {
      analyzeClass(stmt, topEnv)
    } else {
      analyzeStatement(stmt, topEnv, { scopeName: program.scopeDirective?.scopeName })
    }
  }

  // Check scope ambiguity for unannotated functions reached by multiple scopes
  for (const [fnName, scopes] of fnScopes.entries()) {
    if (scopes.size > 1) {
      const info = fnInfos.get(fnName)
      const fnNode = functionDecls.get(fnName)
      if (info && fnNode) {
        const mutatesShared = Array.from(info.assigns).some((v) => topEnv.outerVars.has(v))
        if (mutatesShared) {
          pushDiag(
            'DPLX3011',
            `Scope ambiguity: function '${fnName}' accesses shared state and is called from multiple scopes (${Array.from(scopes).join(', ')}); add an explicit 'scope' annotation.`,
            fnNode.nameSpan
          )
        }
      }
    }
  }

  // Pass 3: Step Transition Graph Simulation
  for (const { rootFn, rootScope, reachableFns } of stepsScopes) {
    const stepMap = new Map<string, IfStmtNode>()
    const scopeRefs = new Set<string>()
    for (const fnName of reachableFns) {
      const info = fnInfos.get(fnName)
      if (!info) continue
      for (const r of info.refs) scopeRefs.add(r)
      for (const ifNode of info.stepIfs) {
        if (ifNode.stepLabel) stepMap.set(ifNode.stepLabel, ifNode)
      }
    }

    for (const stepPath of rootFn.stepsBlock!.paths) {
      const pathEnv: Env = {
        resources: new Map(),
        arrays: new Map(),
        outerVars: new Set(topEnv.outerVars),
        varClassTypes: new Map(topEnv.varClassTypes),
      }
      for (const [k, st] of topEnv.resources.entries()) {
        if (scopeRefs.has(k)) {
          pathEnv.resources.set(k, { ...st, completedTasks: new Set(st.completedTasks) })
        }
      }
      for (const [k, arr] of topEnv.arrays.entries()) {
        if (scopeRefs.has(k)) {
          pathEnv.arrays.set(
            k,
            arr.map((item) => ({ ...item, completedTasks: new Set(item.completedTasks) }))
          )
        }
      }

      for (let i = 0; i < stepPath.items.length; i++) {
        const item = stepPath.items[i]
        const isLast = i === stepPath.items.length - 1
        const stepIf = stepMap.get(item.name)
        if (!stepIf) {
          pushDiag(
            'DPLX3012',
            `Step '${item.name}' declared in 'steps' has no matching 'if ... steps ${item.name}' block.`,
            item.span
          )
          break
        }

        const stepCtx = {
          scopeName: rootScope,
          stepsBlock: rootFn.stepsBlock,
          inLoopStep: item.isLoop,
          skipStepIfs: false,
        }
        const preStepEnv = cloneEnv(pathEnv)
        const thenHasEnds = blockContainsEnds(stepIf.thenBlock)
        const thenRes = analyzeBlock(stepIf.thenBlock, pathEnv, stepCtx)

        if (item.isLoop && !thenRes.terminated) {
          analyzeBlock(stepIf.thenBlock, cloneEnv(pathEnv), stepCtx)
        }

        let elseHasNonStepEnds = false
        if (stepIf.elseBranch) {
          const isStepElseIf =
            'kind' in stepIf.elseBranch &&
            stepIf.elseBranch.kind === 'IfStmt' &&
            Boolean(stepIf.elseBranch.stepLabel)
          if (!isStepElseIf) {
            const elseContainsEnds =
              'kind' in stepIf.elseBranch && stepIf.elseBranch.kind === 'IfStmt'
                ? blockContainsEnds(stepIf.elseBranch.thenBlock) ||
                  (stepIf.elseBranch.elseBranch && !('kind' in stepIf.elseBranch.elseBranch)
                    ? blockContainsEnds(stepIf.elseBranch.elseBranch as BlockNode)
                    : false)
                : blockContainsEnds(stepIf.elseBranch as BlockNode)
            if (elseContainsEnds) {
              elseHasNonStepEnds = true
              const elseCheckEnv = cloneEnv(preStepEnv)
              if ('kind' in stepIf.elseBranch && stepIf.elseBranch.kind === 'IfStmt') {
                analyzeIf(stepIf.elseBranch, elseCheckEnv, stepCtx)
              } else {
                analyzeBlock(stepIf.elseBranch as BlockNode, elseCheckEnv, stepCtx)
              }
            }
          }
        }

        if (isLast && stepPath.hasEnds && !thenHasEnds && !elseHasNonStepEnds) {
          checkUnconsumedOnExit(pathEnv, stepIf.thenBlock.span)
        }

        if (thenRes.terminated && !isLast) {
          break
        }
      }
    }
  }

  function analyzeClass(cls: ClassDeclNode, parentEnv: Env): void {
    for (const m of cls.members) {
      if (m.body) {
        const mEnv: Env = {
          resources: new Map(),
          arrays: new Map(),
          outerVars: new Set(parentEnv.outerVars),
          varClassTypes: new Map(parentEnv.varClassTypes),
        }
        const res = analyzeBlock(m.body, mEnv, {
          scopeName: m.scopeDirective?.scopeName,
          declaredTodo: m.todoTask,
        })
        if (!res.terminated) {
          checkUnconsumedOnExit(mEnv, m.body.span)
        }
      }
    }
  }

  return { diagnostics, definitions, hovers }
}

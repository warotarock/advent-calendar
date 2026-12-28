import * as assert from 'node:assert/strict'
import * as fs from 'node:fs'
import * as path from 'node:path'
import { describe, it } from 'node:test'
import { compileSource, TypeScriptBridge } from '../index'

describe('DuplexLang Lexer', () => {
  it('rejects tab indentation and odd indentation and trailing semicolons', () => {
    const src = [
      'function test()',
      '\tconst a = 1',
      '   const b = 2',
      '  const c = 3;',
    ].join('\n')

    const res = compileSource(src, 'bad_lex.dplx')
    const codes = res.lex.diagnostics.map((d) => d.code)
    assert.ok(codes.includes('DPLX1001'), 'expected DPLX1001 for tab')
    assert.ok(codes.includes('DPLX1002'), 'expected DPLX1002 for odd indent')
    assert.ok(codes.includes('DPLX1005'), 'expected DPLX1005 for trailing semicolon')
  })
})

describe('DuplexLang Transpiler & SourceMap', () => {
  it('transpiles extended functions, indented literals, and strips task metadata', () => {
    const src = [
      'function greet()',
      '  arguments',
      '    name: string',
      '  returns',
      '    string',
      '  body',
      '    const list = []',
      "      'a'",
      "      'b'",
      '    return name + list.length.toString()',
    ].join('\n')

    const res = compileSource(src, 'greet.dplx')
    assert.equal(res.diagnostics.length, 0)
    assert.ok(res.emit.tsCode.includes('function greet(name: string): string'))
    assert.ok(res.emit.tsCode.includes("const list = [\n    'a',\n    'b'\n  ];"))
    assert.ok(res.emit.mappings.length > 0)

    const bridge = new TypeScriptBridge()
    bridge.updateFile('greet.dplx', res.emit)
    const jsCode = bridge.emitJavaScript('greet.dplx')
    assert.ok(jsCode && jsCode.includes('function greet(name)'), 'expected JS output')
    assert.ok(!jsCode.includes(': string'), 'expected types stripped in JS output')
  })
})

describe('DuplexLang Task & Lifecycle Analyzer', () => {
  it('passes valid todo -> completes, compound tasks, and done chains', () => {
    const src = [
      'function openRes(): string todo CloseTask',
      "  return 'res'",
      'function closeRes(r: string) completes r: CloseTask',
      '  console.log(r)',
      'function validFlow()',
      '  const r = openRes()',
      '  closeRes(r)',
    ].join('\n')

    const res = compileSource(src, 'valid.dplx')
    assert.equal(res.diagnostics.length, 0)
  })

  it('detects unconsumed, double-complete, use-after-complete, and done violations', () => {
    const src = [
      'function openRes(): string todo CloseTask',
      "  return 'res'",
      'function closeRes(r: string) completes r: CloseTask',
      '  console.log(r)',
      'function useRes(r: string)',
      '  console.log(r)',
      'function needDone(r: string done CloseTask)',
      '  console.log(r)',
      'function badFlow()',
      '  const a = openRes()',
      '  needDone(a)',
      '  closeRes(a)',
      '  useRes(a)',
      '  closeRes(a)',
      '  const b = openRes()',
    ].join('\n')

    const res = compileSource(src, 'bad.dplx')
    const codes = res.analysis.diagnostics.map((d) => d.code)
    assert.ok(codes.includes('DPLX3004'), 'expected done precondition error')
    assert.ok(codes.includes('DPLX3003'), 'expected use-after-complete error')
    assert.ok(codes.includes('DPLX3005'), 'expected double-complete error')
    assert.ok(codes.includes('DPLX3001'), 'expected unconsumed task error for b')
  })

  it('requires explicit todo on return when delegating unconsumed tasks (DPLX3009)', () => {
    const missingTodoSrc = [
      'function openRes(): string todo CloseTask',
      "  return 'res'",
      'function hoge()',
      '  return openRes()',
    ].join('\n')

    const errRes = compileSource(missingTodoSrc, 'missing_todo.dplx')
    assert.ok(
      errRes.analysis.diagnostics.some((d) => d.code === 'DPLX3009'),
      'expected DPLX3009 when returning todo without explicit declaration'
    )

    const validTodoSrc = [
      'function openRes(): string todo CloseTask',
      "  return 'res'",
      'function hoge(): string todo CloseTask',
      '  return openRes()',
    ].join('\n')

    const okRes = compileSource(validTodoSrc, 'valid_todo.dplx')
    assert.equal(okRes.diagnostics.length, 0)
  })

  it('requires var: target on completes/guards (DPLX2004) and supports mutable todo transitions', () => {
    const omitVarSrc = [
      'function closeRes(r: string) completes CloseTask',
      '  console.log(r)',
    ].join('\n')
    const omitRes = compileSource(omitVarSrc, 'omit_var.dplx')
    assert.ok(
      omitRes.parse.diagnostics.some((d) => d.code === 'DPLX2004'),
      'expected DPLX2004 when completes omits var: target'
    )

    const mutableSrc = [
      'function alloc(): string todo CreateTex',
      "  return 'tex'",
      'function init()',
      '  arguments',
      '    t: string',
      '  completes',
      '    t: CreateTex',
      '  todo',
      '    t: ReleaseTex',
      '  body',
      '    console.log(t)',
      'function draw(t: string done CreateTex)',
      '  console.log(t)',
      'function release(t: string) completes t: ReleaseTex',
      '  console.log(t)',
      'function main()',
      '  const tex = alloc()',
      '  init(tex)',
      '  draw(tex)',
      '  release(tex)',
    ].join('\n')
    const mutRes = compileSource(mutableSrc, 'mutable.dplx')
    assert.equal(mutRes.diagnostics.length, 0)

    const leakSrc = [
      'function alloc(): string todo CreateTex',
      "  return 'tex'",
      'function init(t: string) completes t: CreateTex todo t: ReleaseTex',
      '  console.log(t)',
      'function main()',
      '  const tex = alloc()',
      '  init(tex)',
    ].join('\n')
    const leakRes = compileSource(leakSrc, 'mutable_leak.dplx')
    assert.ok(
      leakRes.analysis.diagnostics.some((d) => d.code === 'DPLX3001'),
      'expected DPLX3001 when mutable todo ReleaseTex is not released'
    )
  })

  it('supports constructor todo this: ... and class-scoped method resolution', () => {
    const okSrc = [
      'class BufA',
      '  constructor() todo this: AllocA',
      '    console.log("a")',
      '  close() completes this: AllocA',
      '    console.log("close a")',
      'class BufB',
      '  constructor() todo this: AllocB',
      '    console.log("b")',
      '  close() completes this: AllocB',
      '    console.log("close b")',
      'function main()',
      '  const a = new BufA()',
      '  const b = new BufB()',
      '  a.close()',
      '  b.close()',
    ].join('\n')

    const okRes = compileSource(okSrc, 'ctor_ok.dplx')
    assert.equal(okRes.diagnostics.length, 0)

    const forgotSrc = [
      'class BufA',
      '  constructor() todo this: AllocA',
      '    console.log("a")',
      '  close() completes this: AllocA',
      '    console.log("close a")',
      'function main()',
      '  const a = new BufA()',
    ].join('\n')

    const forgotRes = compileSource(forgotSrc, 'ctor_forgot.dplx')
    assert.ok(
      forgotRes.analysis.diagnostics.some((d) => d.code === 'DPLX3001'),
      'expected DPLX3001 when constructor todo is not completed'
    )
  })

  it('supports positive guards condition (if isClosed(x) return)', () => {
    const src = [
      'function openRes(): string todo CloseTask',
      "  return 'res'",
      'function isClosed(r: string): boolean guards r: CloseTask',
      '  return true',
      'function closeRes(r: string) completes r: CloseTask',
      '  console.log(r)',
      'function demo()',
      '  const r = openRes()',
      '  if isClosed(r)',
      '    return',
      '  closeRes(r)',
    ].join('\n')

    const res = compileSource(src, 'pos_guard.dplx')
    assert.equal(res.diagnostics.length, 0)
  })

  it('verifies steps/loops/ends transitions across top-level state and call graphs', () => {
    const header = [
      'scope none',
      'function createTex(): string todo CreateTex',
      "  return 'tex'",
      'function uploadTex(t: string): string completes t: CreateTex todo ReleaseTex',
      '  return t',
      'function renderTex(t: string done CreateTex)',
      '  console.log(t)',
      'function destroyTex(t: string) completes t: ReleaseTex',
      '  console.log(t)',
      "let mode = 'loading'",
      'let shouldStop = false',
      'let tex = createTex()',
    ]

    // 1. Missing destroyTex in Render step's ends block -> DPLX3001
    const missingRenderDestroy = [
      ...header,
      'export function loop()',
      '  scope RenderLoop',
      '    steps',
      '      Loading > loops Render > ends',
      '      Loading > ends',
      '  body',
      '    tick()',
      'function tick()',
      "  if mode === 'loading' steps Loading",
      '    tex = uploadTex(tex)',
      '    if shouldStop',
      '      ends RenderLoop',
      '        destroyTex(tex)',
      '    else',
      "      mode = 'ready'",
      "  else if mode === 'ready' steps Render",
      '    renderTex(tex)',
      '    if shouldStop',
      '      ends RenderLoop',
      "        mode = 'closed'",
    ].join('\n')
    const res1 = compileSource(missingRenderDestroy, 'missing_render_destroy.dplx')
    assert.ok(
      res1.analysis.diagnostics.some((d) => d.code === 'DPLX3001'),
      'expected DPLX3001 when Render ends omits destroyTex'
    )

    // 2. Missing destroyTex in Loading step's ends block -> DPLX3001
    const missingLoadingDestroy = [
      ...header,
      'export function loop()',
      '  scope RenderLoop',
      '    steps',
      '      Loading > loops Render > ends',
      '      Loading > ends',
      '  body',
      '    tick()',
      'function tick()',
      "  if mode === 'loading' steps Loading",
      '    tex = uploadTex(tex)',
      '    if shouldStop',
      '      ends RenderLoop',
      "        mode = 'closed'",
      '    else',
      "      mode = 'ready'",
      "  else if mode === 'ready' steps Render",
      '    renderTex(tex)',
      '    if shouldStop',
      '      ends RenderLoop',
      '        destroyTex(tex)',
    ].join('\n')
    const res2 = compileSource(missingLoadingDestroy, 'missing_loading_destroy.dplx')
    assert.ok(
      res2.analysis.diagnostics.some((d) => d.code === 'DPLX3001'),
      'expected DPLX3001 when Loading ends omits destroyTex'
    )

    // 3. Deleting the entire ends block from Render -> DPLX3001
    const missingEndsBlock = [
      ...header,
      'export function loop()',
      '  scope RenderLoop',
      '    steps',
      '      Loading > loops Render > ends',
      '  body',
      '    tick()',
      'function tick()',
      "  if mode === 'loading' steps Loading",
      '    tex = uploadTex(tex)',
      "    mode = 'ready'",
      "  else if mode === 'ready' steps Render",
      '    renderTex(tex)',
    ].join('\n')
    const res3 = compileSource(missingEndsBlock, 'missing_ends_block.dplx')
    assert.ok(
      res3.analysis.diagnostics.some((d) => d.code === 'DPLX3001'),
      'expected DPLX3001 when Render has no ends block at all'
    )

    // 4. Calling renderTex (done CreateTex) without Loading preceding it -> DPLX3004
    const skipLoading = [
      ...header,
      'export function loop()',
      '  scope RenderLoop',
      '    steps',
      '      loops Render > ends',
      '  body',
      '    tick()',
      'function tick()',
      "  if mode === 'ready' steps Render",
      '    renderTex(tex)',
      '    if shouldStop',
      '      ends RenderLoop',
      '        destroyTex(tex)',
    ].join('\n')
    const res4 = compileSource(skipLoading, 'skip_loading.dplx')
    assert.ok(
      res4.analysis.diagnostics.some((d) => d.code === 'DPLX3004'),
      'expected DPLX3004 when Render runs without Loading completing CreateTex'
    )

    // 5. Overwriting outer variable inside loops Render -> DPLX3006
    const loopOverwrite = [
      ...header,
      'export function loop()',
      '  scope RenderLoop',
      '    steps',
      '      Loading > loops Render > ends',
      '  body',
      '    tick()',
      'function tick()',
      "  if mode === 'loading' steps Loading",
      '    tex = uploadTex(tex)',
      "    mode = 'ready'",
      "  else if mode === 'ready' steps Render",
      '    tex = createTex()',
      '    if shouldStop',
      '      ends RenderLoop',
      '        destroyTex(tex)',
    ].join('\n')
    const res5 = compileSource(loopOverwrite, 'loop_overwrite.dplx')
    assert.ok(
      res5.analysis.diagnostics.some((d) => d.code === 'DPLX3006'),
      'expected DPLX3006 when loops step overwrites outer variable with new todo'
    )
  })

  it('isolates event callbacks so ends without guards catches unconsumed tasks', () => {
    const base = [
      'scope none',
      'function openRes(): string todo CloseResTask',
      "  return 'res'",
      'function closeRes(r: string) completes r: CloseResTask',
      '  console.log(r)',
      'function isClosed(r: string): boolean guards r: CloseResTask',
      '  return true',
      'function closeGeneric()',
      "  console.log('closed')",
      'function terminateSession() ends WindowSessionScope',
      "  console.log('terminated')",
    ]

    // 1. Missing guard before ends block -> DPLX3001
    const unguardedEndsBlock = [
      ...base,
      'export function startApp(',
      '  onRelease: (cb: () => void) => void',
      '  onExit: (cb: () => void) => void',
      ') scope WindowSessionScope',
      '  const res = openRes()',
      '  onRelease()',
      '    () => {}',
      '      closeRes(res)',
      '  onExit()',
      '    () => {}',
      '      ends WindowSessionScope',
      '        closeGeneric() ends WindowSessionScope',
    ].join('\n')
    const r1 = compileSource(unguardedEndsBlock, 'unguarded_block.dplx')
    assert.ok(
      r1.analysis.diagnostics.some((d) => d.code === 'DPLX3001'),
      'expected DPLX3001 when ends block in callback runs without guard'
    )

    // 2. Missing guard before definition-side ends call -> DPLX3001
    const unguardedDefEnds = [
      ...base,
      'export function startApp(',
      '  onRelease: (cb: () => void) => void',
      '  onExit: (cb: () => void) => void',
      ') scope WindowSessionScope',
      '  const res = openRes()',
      '  onRelease()',
      '    () => {}',
      '      closeRes(res)',
      '  onExit()',
      '    () => {}',
      '      terminateSession()',
    ].join('\n')
    const r2 = compileSource(unguardedDefEnds, 'unguarded_def.dplx')
    assert.ok(
      r2.analysis.diagnostics.some((d) => d.code === 'DPLX3001'),
      'expected DPLX3001 when definition-side ends call in callback runs without guard'
    )

    // 3. Guarded with `if !isClosed(res) return` before ends -> 0 errors
    const guarded = [
      ...base,
      'export function startApp(',
      '  onRelease: (cb: () => void) => void',
      '  onExit: (cb: () => void) => void',
      ') scope WindowSessionScope',
      '  const res = openRes()',
      '  onRelease()',
      '    () => {}',
      '      closeRes(res)',
      '  onExit()',
      '    () => {}',
      '      if !isClosed(res)',
      '        return',
      '      terminateSession()',
    ].join('\n')
    const r3 = compileSource(guarded, 'guarded.dplx')
    assert.equal(r3.diagnostics.length, 0)

    // 4. Callback creates local todo resource without consuming it -> DPLX3001
    const localLeak = [
      ...base,
      'export function startApp(onClick: (cb: () => void) => void) scope WindowSessionScope',
      '  onClick()',
      '    () => {}',
      '      const tmp = openRes()',
      '      console.log(tmp)',
    ].join('\n')
    const r4 = compileSource(localLeak, 'cb_local_leak.dplx')
    assert.ok(
      r4.analysis.diagnostics.some((d) => d.code === 'DPLX3001'),
      'expected DPLX3001 when callback leaks its own local todo resource'
    )
  })

  it('validates examples/01..03 and 05 cleanly, and catches all errors in examples/04', () => {
    const examplesDir = path.resolve(__dirname, '../../../../examples')
    const cleanFiles = [
      '01_syntax_basics.dplx',
      '02_task_lifecycle.dplx',
      '03_scopes_and_steps.dplx',
      '05_practical_web_api.dplx',
    ]

    for (const file of cleanFiles) {
      const content = fs.readFileSync(path.join(examplesDir, file), 'utf8')
      const res = compileSource(content, file)
      assert.equal(
        res.diagnostics.length,
        0,
        `Expected 0 diagnostics in ${file}, got: ${JSON.stringify(res.diagnostics, null, 2)}`
      )
    }

    const errContent = fs.readFileSync(
      path.join(examplesDir, '04_static_analysis_errors.dplx'),
      'utf8'
    )
    const errRes = compileSource(errContent, '04_static_analysis_errors.dplx')
    const errCodes = new Set(errRes.analysis.diagnostics.map((d) => d.code))
    assert.ok(errCodes.has('DPLX3001'))
    assert.ok(errCodes.has('DPLX3002'))
    assert.ok(errCodes.has('DPLX3003'))
    assert.ok(errCodes.has('DPLX3005'))
    assert.ok(errCodes.has('DPLX3006'))
    assert.ok(errCodes.has('DPLX3007'))
    assert.ok(errCodes.has('DPLX3008'))
  })
})

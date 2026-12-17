// ErrorScope の push / pop（LIFO順）と同期例外を一括管理するヘルパー

export type ErrorScopeResult<T> =
  | { readonly ok: true; readonly value: T }
  | {
      readonly ok: false
      readonly message: string
      readonly cause: unknown
      readonly partialResult?: T
    }

function extractErrorMessage(cause: unknown, fallback: string): string {
  if (cause instanceof Error) {
    return cause.message
  }
  if (
    typeof cause === 'object' &&
    cause !== null &&
    'message' in cause &&
    typeof cause.message === 'string'
  ) {
    return cause.message
  }
  return fallback
}

export async function runWithErrorScopes<T>(
  { device, scopes, fallbackMessage }: { device: GPUDevice, scopes: readonly GPUErrorFilter[], fallbackMessage: string },
  fn: () => T
): Promise<ErrorScopeResult<T>> {
  for (const scope of scopes) {
    device.pushErrorScope(scope)
  }

  let value: T | undefined
  let hasValue = false
  let syncError: unknown

  try {
    value = fn()
    hasValue = true
  } catch (error) {
    syncError = error
  }

  // LIFO順で積んだ分だけ必ず1回ずつ popErrorScope を呼ぶ
  const popPromises = scopes.map(() =>
    device.popErrorScope().catch((e: unknown) => e)
  )
  const scopeErrors = await Promise.all(popPromises)
  const gpuError = scopeErrors.find((err) => err !== null)

  if (syncError || gpuError || !hasValue) {
    const cause = syncError ?? gpuError
    return {
      ok: false,
      message: extractErrorMessage(cause, fallbackMessage),
      cause,
      partialResult: value,
    }
  }

  return {
    ok: true,
    value: value as T,
  }
}

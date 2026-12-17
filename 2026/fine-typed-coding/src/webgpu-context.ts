import { WebGPUReady } from './webgpu'

export enum WebGPUContextState {
  Ready = 'webgpu-context-ready',
  NullObjectError = 'webgpu-context-null-object-error',
  ConfigureReady = 'webgpu-context-configure-ready',
  SetupReady = 'webgpu-context-setup-ready',
  SetupUnknownError = 'webgpu-context-setup-unknown-error',
}

// WebGPUコンテキストに対する初期化処理を行う
export type WebGPUContextReady = {
  readonly state: WebGPUContextState.Ready
  readonly adapter: GPUAdapter
  readonly device: GPUDevice
  readonly context: GPUCanvasContext
}

export type WebGPUContextNullObjectError = {
  readonly state: WebGPUContextState.NullObjectError
}

export async function initializeWebGPUContext(state: WebGPUReady, canvas: HTMLCanvasElement): Promise<WebGPUContextReady | WebGPUContextNullObjectError> {
  // Canvas要素とコンテキストの取得
  const context = canvas.getContext('webgpu')
  if (!context) {
    return {
      state: WebGPUContextState.NullObjectError,
    }
  }
  return {
    state: WebGPUContextState.Ready,
    adapter: state.adapter,
    device: state.device,
    context,
  }
}

// WebGPUコンテキストに対する初期設定を行う
export type WebGPUContextConfigureReady = {
  readonly state: WebGPUContextState.ConfigureReady
  readonly adapter: GPUAdapter
  readonly device: GPUDevice
  readonly textureFormat: GPUTextureFormat
  readonly context: GPUCanvasContext
}

export function configureWebGPUContext(state: WebGPUContextReady): WebGPUContextConfigureReady {
  // 最適なテクスチャの形式を取得（MDNによると値は必ず返り、例外も無いらしい）
  const format = navigator.gpu.getPreferredCanvasFormat()
  // コンテキストの設定(MDNには例外は書いていなかった)
  state.context.configure({
    device: state.device,
    format,
    alphaMode: 'premultiplied',
  })
  return {
    state: WebGPUContextState.ConfigureReady,
    adapter: state.adapter,
    device: state.device,
    textureFormat: format,
    context: state.context,
  }
}

// WebGPUコンテキストの一連の初期化処理を行う
export type WebGPUContextSetupReady = {
  readonly state: WebGPUContextState.SetupReady
  readonly adapter: GPUAdapter
  readonly device: GPUDevice
  readonly textureFormat: GPUTextureFormat
  readonly context: GPUCanvasContext
}

export type WebGPUContextSetupError = {
  readonly state: WebGPUContextState.SetupUnknownError
  readonly error: unknown
}

export type WebGPUContextSetupResult =
  | WebGPUContextNullObjectError
  | WebGPUContextSetupReady
  | WebGPUContextSetupError

export async function setupWebGPUContext(state: WebGPUReady, canvas: HTMLCanvasElement): Promise<WebGPUContextSetupResult> {
  try {
    const contextResult = await initializeWebGPUContext(state, canvas)
    if (contextResult.state !== WebGPUContextState.Ready) {
      return contextResult
    }

    const configureResult = configureWebGPUContext(contextResult)

    return {
      state: WebGPUContextState.SetupReady,
      adapter: configureResult.adapter,
      device: configureResult.device,
      context: configureResult.context,
      textureFormat: configureResult.textureFormat,
    }
  } catch (error) {
    return {
      state: WebGPUContextState.SetupUnknownError,
      error: error,
    }
  }
}

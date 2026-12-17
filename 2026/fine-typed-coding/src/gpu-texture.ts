import { runWithErrorScopes } from "./error-scope"
import { WebGPUDeviceReady, WebGPUReady } from "./webgpu"
import { WebGPUContextReady, WebGPUContextSetupReady } from "./webgpu-context"

export type WebGPUWithDevice =
  | WebGPUDeviceReady
  | WebGPUReady
  | WebGPUContextReady
  | WebGPUContextSetupReady

export enum GPUTextureState {
  Ready = 'ready',
  GPUError = 'gpu-error',
  UnknownError = 'unknown-error',
  Destroyed = 'destroyed',
}

export type GPUTextureCreateOptions = {
  readonly format?: GPUTextureFormat
}

export type GPUTextureSource = {
  readonly label: string
  readonly bitmap: ImageBitmap
}

// 内部中間状態および「未解放リソース付きエラー」のenum（外部には非公開）
enum InternalGPUTextureState {
  Allocated = 'allocated',
  Stored = 'stored',
  AllocateErrorNeedsCleanup = 'allocate-error-needs-cleanup',
  StoreErrorNeedsCleanup = 'store_error-needs-cleanup',
  ViewErrorNeedsCleanup = 'view-error-needs-cleanup',
}

// GPUTexture の領域確保
type AllocatedTexture = {
  readonly state: InternalGPUTextureState.Allocated
  readonly width: number
  readonly height: number
  readonly bitmap: ImageBitmap
  readonly texture: GPUTexture
}

type AllocateErrorNeedsCleanup = {
  readonly state: InternalGPUTextureState.AllocateErrorNeedsCleanup
  readonly message: string
  readonly cause?: unknown
  readonly bitmap: ImageBitmap
  readonly texture?: GPUTexture
}

async function allocateGPUTexture(
  source: GPUTextureSource,
  webGPU: WebGPUWithDevice,
  options?: GPUTextureCreateOptions
): Promise<AllocatedTexture | AllocateErrorNeedsCleanup> {
  const { width, height } = source.bitmap
  const format = options?.format ?? 'rgba8unorm'

  const result = await runWithErrorScopes(
    {
      device: webGPU.device,
      scopes: ['out-of-memory', 'validation'],
      fallbackMessage: 'Failed to allocate GPU texture.',
    },
    () => {
      return webGPU.device.createTexture({
        label: `texture:${source.label}`,
        size: [width, height, 1],
        format,
        usage:
          GPUTextureUsage.TEXTURE_BINDING |
          GPUTextureUsage.COPY_DST |
          GPUTextureUsage.RENDER_ATTACHMENT,
      })
    }
  )

  if (!result.ok) {
    return {
      state: InternalGPUTextureState.AllocateErrorNeedsCleanup,
      message: result.message,
      cause: result.cause,
      bitmap: source.bitmap,
      texture: result.partialResult,
    }
  }

  return {
    state: InternalGPUTextureState.Allocated,
    width,
    height,
    bitmap: source.bitmap,
    texture: result.value,
  }
}

// 画像データの GPU への転送
type StoredTexture = {
  readonly state: InternalGPUTextureState.Stored
  readonly width: number
  readonly height: number
  readonly texture: GPUTexture
}

type StoreErrorNeedsCleanup = {
  readonly state: InternalGPUTextureState.StoreErrorNeedsCleanup
  readonly message: string
  readonly cause?: unknown
  readonly bitmap: ImageBitmap
  readonly texture: GPUTexture
}

async function storeTextureImage(
  state: AllocatedTexture,
  webGPU: WebGPUWithDevice
): Promise<StoredTexture | StoreErrorNeedsCleanup> {
  const result = await runWithErrorScopes(
    {
      device: webGPU.device,
      scopes: ['validation'],
      fallbackMessage: 'Failed to store texture image.',
    },
    () => {
      return webGPU.device.queue.copyExternalImageToTexture(
        { source: state.bitmap },
        { texture: state.texture },
        [state.width, state.height]
      )
    }
  )

  if (!result.ok) {
    return {
      state: InternalGPUTextureState.StoreErrorNeedsCleanup,
      message: result.message,
      cause: result.cause,
      bitmap: state.bitmap,
      texture: state.texture,
    }
  }

  return {
    state: InternalGPUTextureState.Stored,
    width: state.width,
    height: state.height,
    texture: state.texture,
  }
}

// GPUTextureView の生成
export type ReadyTexture = {
  readonly state: GPUTextureState.Ready
  readonly width: number
  readonly height: number
  readonly texture: GPUTexture
  readonly view: GPUTextureView
}

type ViewErrorNeedsCleanup = {
  readonly state: InternalGPUTextureState.ViewErrorNeedsCleanup
  readonly message: string
  readonly cause?: unknown
  readonly texture: GPUTexture
}

async function createTextureView(
  state: StoredTexture,
  webGPU: WebGPUWithDevice
): Promise<ReadyTexture | ViewErrorNeedsCleanup> {
  const result = await runWithErrorScopes(
    {
      device: webGPU.device,
      scopes: ['validation'],
      fallbackMessage: 'Failed to create GPU texture view.',
    },
    () => {
      return state.texture.createView()
    }
  )

  if (!result.ok) {
    return {
      state: InternalGPUTextureState.ViewErrorNeedsCleanup,
      message: result.message,
      cause: result.cause,
      texture: state.texture,
    }
  }

  return {
    state: GPUTextureState.Ready,
    width: state.width,
    height: state.height,
    texture: state.texture,
    view: result.value,
  }
}

// 未解放エラー型をリソース解放してから公開用の TextureGPUError に変換する
export type TextureGPUError = {
  readonly state: GPUTextureState.GPUError
  readonly message: string
  readonly cause?: unknown
}

type TextureErrorNeedsCleanup =
  | AllocateErrorNeedsCleanup
  | StoreErrorNeedsCleanup
  | ViewErrorNeedsCleanup

function cleanupTextureError(err: TextureErrorNeedsCleanup): TextureGPUError {
  err.texture?.destroy()

  return {
    state: GPUTextureState.GPUError,
    message: err.message,
    cause: err.cause,
  }
}

// ImageBitmap から GPUTexture を構築する一連の処理
export type GPUTextureUnknownError = {
  readonly state: GPUTextureState.UnknownError
  readonly url: string
  readonly message: string
  readonly cause?: unknown
}

export type GPUTextureSetupResult =
  | ReadyTexture
  | TextureGPUError
  | GPUTextureUnknownError

export async function setupGPUTexture(
  source: GPUTextureSource,
  webGPU: WebGPUWithDevice,
  options?: GPUTextureCreateOptions
): Promise<GPUTextureSetupResult> {
  try {
    const allocated = await allocateGPUTexture(source, webGPU, options)
    if (allocated.state !== InternalGPUTextureState.Allocated) {
      return cleanupTextureError(allocated)
    }

    const stored = await storeTextureImage(allocated, webGPU)
    if (stored.state !== InternalGPUTextureState.Stored) {
      return cleanupTextureError(stored)
    }

    const ready = await createTextureView(stored, webGPU)
    if (ready.state !== GPUTextureState.Ready) {
      return cleanupTextureError(ready)
    }

    return ready
  } catch (error) {
    return {
      state: GPUTextureState.UnknownError,
      url: source.label,
      message: error instanceof Error ? error.message : 'Unknown error while setting up GPU texture.',
      cause: error,
    }
  }
}

// テクスチャを破棄する
export type DestroyedTexture = {
  readonly state: GPUTextureState.Destroyed
}

export function destroyGPUTexture(ready: ReadyTexture): DestroyedTexture {
  ready.texture.destroy()

  return {
    state: GPUTextureState.Destroyed,
  }
}

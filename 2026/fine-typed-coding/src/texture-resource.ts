import {
  DestroyedTexture,
  destroyGPUTexture,
  GPUTextureCreateOptions,
  GPUTextureSetupResult,
  GPUTextureState,
  GPUTextureUnknownError,
  ReadyTexture,
  setupGPUTexture,
  TextureGPUError,
  WebGPUWithDevice,
} from "./gpu-texture"

export { GPUTextureState }
export type { GPUTextureUnknownError, ReadyTexture, TextureGPUError, WebGPUWithDevice }

export enum TextureResourceState {
  Unloaded = 'unloaded',
  FetchError = 'fetch-error',
  DecodeError = 'decode-error',
  ImageLoaded = 'image-loaded',
  GPUReadyNeedsCleanup = 'gpu-ready-needs-cleanup',
  GPUSetupErrorNeedsCleanup = 'gpu-setup-error-needs-cleanup',
  GPUSetupError = 'gpu-setup-error',
  Ready = 'ready',
  Locked = 'locked',
  Destroyed = 'destroyed',
}

export type TextureLoadOptions = GPUTextureCreateOptions & {
  readonly colorSpaceConversion?: ColorSpaceConversion
}

// テクスチャの初期状態（未読み込み）を作成する
export type UnloadedTextureResource = {
  readonly state: TextureResourceState.Unloaded
  readonly url: string
}

export function createUnloadedTextureResource(url: string): UnloadedTextureResource {
  return {
    state: TextureResourceState.Unloaded,
    url,
  }
}

// URLからの画像取得・デコード
type ImageLoadedTextureResource = {
  readonly state: TextureResourceState.ImageLoaded
  readonly url: string
  readonly bitmap: ImageBitmap
}

export type TextureFetchError = {
  readonly state: TextureResourceState.FetchError
  readonly url: string
  readonly status?: number
  readonly message: string
  readonly cause?: unknown
}

export type TextureDecodeError = {
  readonly state: TextureResourceState.DecodeError
  readonly url: string
  readonly message: string
  readonly cause?: unknown
}

async function fetchTextureImage(
  state: UnloadedTextureResource,
  options?: TextureLoadOptions
): Promise<ImageLoadedTextureResource | TextureFetchError | TextureDecodeError> {
  let response: Response
  try {
    response = await fetch(state.url)
  } catch (error) {
    return {
      state: TextureResourceState.FetchError,
      url: state.url,
      message: error instanceof Error ? error.message : 'Network error while fetching texture.',
      cause: error,
    }
  }

  if (!response.ok) {
    return {
      state: TextureResourceState.FetchError,
      url: state.url,
      status: response.status,
      message: `HTTP error ${response.status}: ${response.statusText}`,
    }
  }

  try {
    const blob = await response.blob()
    const bitmap = await createImageBitmap(blob, {
      colorSpaceConversion: options?.colorSpaceConversion ?? 'none',
    })
    return {
      state: TextureResourceState.ImageLoaded,
      url: state.url,
      bitmap,
    }
  } catch (error) {
    return {
      state: TextureResourceState.DecodeError,
      url: state.url,
      message: error instanceof Error ? error.message : 'Failed to decode texture image.',
      cause: error,
    }
  }
}

// テクスチャリソースのGPU側初期化
type GPUReadyNeedsCleanup = {
  readonly state: TextureResourceState.GPUReadyNeedsCleanup
  readonly url: string
  readonly texture: ReadyTexture
  readonly bitmap: ImageBitmap
}

type GPUSetupErrorNeedsCleanup = {
  readonly state: TextureResourceState.GPUSetupErrorNeedsCleanup
  readonly gpuTextureSetupResult: GPUTextureSetupResult
  readonly bitmap: ImageBitmap
}

async function setupResourceGPUTexture(
  state: ImageLoadedTextureResource,
  webGPU: WebGPUWithDevice,
  options?: TextureLoadOptions
): Promise<GPUReadyNeedsCleanup | GPUSetupErrorNeedsCleanup> {

  const gpuTextureSetup = await setupGPUTexture(
    { label: state.url, bitmap: state.bitmap },
    webGPU,
    options
  )
  if (gpuTextureSetup.state !== GPUTextureState.Ready) {
    return {
      state: TextureResourceState.GPUSetupErrorNeedsCleanup,
      gpuTextureSetupResult: gpuTextureSetup,
      bitmap: state.bitmap
    };
  }
  
  return {
    state: TextureResourceState.GPUReadyNeedsCleanup,
    url: state.url,
    texture: gpuTextureSetup,
    bitmap: state.bitmap
  }
}

// ビットマップの開放と結果の作成
export type ReadyTextureResource = {
  readonly state: TextureResourceState.Ready
  readonly url: string
  readonly texture: ReadyTexture
}

type TextureGPUSetupError = {
  readonly state: TextureResourceState.GPUSetupError
  readonly gpuTextureSetupResult: GPUTextureSetupResult
}

type ResultOrErrorNeedsCleanup =
  | GPUReadyNeedsCleanup
  | GPUSetupErrorNeedsCleanup

function cleanupAndResult(state: ResultOrErrorNeedsCleanup): ReadyTextureResource | TextureGPUSetupError {
  state.bitmap.close()

  if (state.state === TextureResourceState.GPUSetupErrorNeedsCleanup) {
    return {
      state: TextureResourceState.GPUSetupError,
      gpuTextureSetupResult: state.gpuTextureSetupResult,
    }
  }

  return {
    state: TextureResourceState.Ready,
    url: state.url,
    texture: state.texture,
  }
}

// テクスチャリソースの一連のロード・GPU初期化処理
export type TextureResouceSetupResult =
  | ReadyTextureResource
  | TextureFetchError
  | TextureDecodeError
  | TextureGPUSetupError

export async function setupTextureResource(
  state: UnloadedTextureResource,
  webGPU: WebGPUWithDevice,
  options?: TextureLoadOptions
): Promise<TextureResouceSetupResult> {
  const imageResult = await fetchTextureImage(state, options)
  if (imageResult.state !== TextureResourceState.ImageLoaded) {
    return imageResult
  }

  const result = await setupResourceGPUTexture(
    imageResult,
    webGPU,
    { format: options?.format }
  )
  if (imageResult.state !== TextureResourceState.ImageLoaded) {
    return imageResult
  }

  return cleanupAndResult(result)
}

// テクスチャの使用、破棄管理
export type DestroyedTextureResource = {
  readonly state: TextureResourceState.Destroyed
  readonly texture: DestroyedTexture
}

// 簡易な所有権管理のための LockedTexture 型を定義する
// テスクチャの開放にはテクスチャリソースが必要なため、描画側はテクスチャの開放ができなくなる
export type LockedTextureResource = {
  readonly state: TextureResourceState.Locked
  readonly view: GPUTextureView
}

export type OnDestroyCallbackOption = {
  onRelease: (destroyed: DestroyedTextureResource) => void
}

const lockedTextureMap = new WeakMap<ReadyTextureResource, LockedTextureResource>()
const destroyCallbackMap = new WeakMap<ReadyTextureResource, OnDestroyCallbackOption[]>()

// テクスチャリソースから描画用テクスチャを取得する
// 何度実行しても同じテクスチャリソースからは同じ描画用テクスチャが取得される
// 任意で破棄時コールバックを登録できる
export function getLockedTexture(
  textureResource: ReadyTextureResource,
  onDestroy?: OnDestroyCallbackOption
): LockedTextureResource {
  let locked = lockedTextureMap.get(textureResource)
  if (!locked) {
    locked = {
      state: TextureResourceState.Locked,
      view: textureResource.texture.view,
    }
    lockedTextureMap.set(textureResource, locked)
  }

  if (onDestroy) {
    const callbacks = destroyCallbackMap.get(textureResource) ?? []
    callbacks.push(onDestroy)
    destroyCallbackMap.set(textureResource, callbacks)
  }

  return locked
}

// GPUテクスチャを破棄して削除済みテクスチャリソースを返す
export function releaseTexture(textureResource: ReadyTextureResource): DestroyedTextureResource {
  let locked = lockedTextureMap.get(textureResource)
  if (locked) {
    lockedTextureMap.delete(textureResource)
  }

  const destroyedGPUTexture = destroyGPUTexture(textureResource.texture)

  const destroyed: DestroyedTextureResource = {
    state: TextureResourceState.Destroyed,
    texture: destroyedGPUTexture
  }

  const callbacks = destroyCallbackMap.get(textureResource)
  if (callbacks) {
    for (const callback of callbacks) {
      callback.onRelease(destroyed)
    }
    destroyCallbackMap.delete(textureResource)
  }

  return destroyed
}

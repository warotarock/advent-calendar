import { createInitialWebGPUState, setupWebGPU, WebGPUState } from './webgpu'
import { setupWebGPUContext, WebGPUContextState } from './webgpu-context'
import { PipelineState, setupPipeline } from './pipeline'
import { renderEmptyFrame, renderFrame, RenderFrameResult, RenderFrameState } from './renderer'
import {
  createUnloadedTextureResource,
  DestroyedTextureResource,
  GPUTextureState,
  LockedTextureResource,
  getLockedTexture,
  ReadyTextureResource,
  releaseTexture,
  setupTextureResource,
  TextureResourceState,
} from './texture-resource'

// 管理側が保持できる状態（ReadyTexture を所有し、解放後は DestroyedTexture に遷移する）
type ManagedTextureResource = ReadyTextureResource | DestroyedTextureResource

// 描画側が保持できる状態（LockedTexture を所有し、解放後は DestroyedTexture に遷移する）
type RendererTexture = LockedTextureResource | DestroyedTextureResource

function showStatus(message: string) {
  const messageElement = document.getElementById('message')
  if (messageElement) {
    messageElement.textContent = message
  }
}

function showMessage(message: string, error?: unknown) {
  const messageElement = document.getElementById('message')
  if (messageElement) {
    messageElement.innerHTML = `${message}${error ? `<br>${JSON.stringify(error)}` : ''}`
  }
  console.error(message, error)
}

async function main() {
  // Type-Stateパターンによる段階的なWebGPU初期化
  const webGPUSetupResult = await setupWebGPU(createInitialWebGPUState())
  switch (webGPUSetupResult.state) {
    case WebGPUState.AdapterNullObjectError:
      showMessage('WebGPUアダプターの取得に失敗しました。')
      return
    case WebGPUState.DeviceNullObjectError:
      showMessage('WebGPUデバイスの取得に失敗しました。')
      return
    case WebGPUState.SetupUnknownError:
      showMessage('WebGPUの初期化中に不明なエラーが発生しました。', webGPUSetupResult.error)
      return
  }

  // この時点で webGPUSetupResult は WebGPUReady 以外ありえない（以下同様）

  // canvas要素の取得
  const canvas = document.getElementById('webgpu-canvas') as HTMLCanvasElement
  if (!canvas) {
    showMessage('canvas要素が見つかりません。')
    return
  }

  // WebGPUコンテキスト初期化
  const setupWebGPUContextResult = await setupWebGPUContext(webGPUSetupResult, canvas)
  switch (setupWebGPUContextResult.state) {
    case WebGPUContextState.NullObjectError:
      showMessage('WebGPUコンテキストの取得に失敗しました。')
      return
    case WebGPUContextState.SetupUnknownError:
      showMessage('WebGPUコンテキストの初期化中に不明なエラーが発生しました。', setupWebGPUContextResult.error)
      return
  }

  // パイプラインのセットアップ
  const pipelineResult = await setupPipeline(setupWebGPUContextResult)
  switch (pipelineResult.state) {
    case PipelineState.ShaderCompilationError:
      showMessage('シェーダーのコンパイルに失敗しました。', pipelineResult.messages)
      return
    case PipelineState.ShaderUnknownError:
      showMessage('シェーダーのセットアップ中に不明なエラーが発生しました。')
      return
    case PipelineState.RenderPipelineError:
      showMessage('レンダーパイプラインのセットアップに失敗しました。', pipelineResult.message)
      return
    case PipelineState.SetupUnknownError:
      showMessage('パイプラインのセットアップ中に不明なエラーが発生しました。', pipelineResult.error)
      return
  }

  // テクスチャのロード
  const textureResource = await setupTextureResource(createUnloadedTextureResource('./texture.png'), webGPUSetupResult)
  switch (textureResource.state) {
    case TextureResourceState.FetchError:
      showMessage('テクスチャの取得に失敗しました。', textureResource.message)
      return
    case TextureResourceState.DecodeError:
      showMessage('テクスチャのデコードに失敗しました。', textureResource.message)
      return
    case TextureResourceState.GPUSetupError:
      if (textureResource.gpuTextureSetupResult.state === GPUTextureState.GPUError) {
        showMessage('GPUテクスチャの作成に失敗しました。', textureResource.gpuTextureSetupResult.message)
      } else {
        showMessage('テクスチャの初期化中に不明なエラーが発生しました。')
      }
      return
  }

  // 【管理側の変数】
  // ReadyTexture の所有権を持ち、releaseTexture を呼ぶことが可能
  let managedTextureResource: ManagedTextureResource = textureResource

  // 【描画側の変数】
  // ReadyTexture を持たないため、描画側から releaseTexture を呼ぶことは型エラーになるため不能
  let rendererTexture: RendererTexture = getLockedTexture(managedTextureResource, {
    onRelease: (destroyed) => {
      rendererTexture = destroyed
      console.log('テクスチャが開放されたため、描画側の状態を destroyed に遷移しました。')
    },
  })

  // 開放ボタンのイベント設定（管理側の変数だけを操作する）
  const releaseButton = document.getElementById('release-texture-button') as HTMLButtonElement | null
  if (releaseButton) {
    releaseButton.addEventListener('click', () => {
      if (managedTextureResource.state !== TextureResourceState.Ready) {
        return
      }
      // Ready -> Destroyed へ遷移（内部で onRelease が発火し描画側も更新される）
      managedTextureResource = releaseTexture(managedTextureResource)
    })
  }

  // 継続的な描画ループ（描画側の変数 rendererTexture のみ参照する）
  let frameCount = 0
  const loop = () => {
    frameCount += 1

    let renderResult: RenderFrameResult
    if (rendererTexture.state === TextureResourceState.Locked) {
      renderResult = renderFrame(pipelineResult, rendererTexture)
    } else {
      renderResult  = renderEmptyFrame(pipelineResult)
    }

    if (renderResult.state === RenderFrameState.Error) {
      showMessage('描画の実行中にエラーが発生しました。', renderResult.message)
    } else {
      showStatus(`描画中 (frame: ${frameCount}) / 描画側: ${rendererTexture.state} / 管理側: ${managedTextureResource.state}`)
      requestAnimationFrame(loop)
    }
  }

  requestAnimationFrame(loop)
}

document.addEventListener('DOMContentLoaded', main)

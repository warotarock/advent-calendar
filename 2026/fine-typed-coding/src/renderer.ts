import { PipelineReady } from './pipeline'
import { LockedTextureResource } from './texture-resource'

export enum RenderFrameState {
  Done = 'render-frame-done',
  Error = 'render-frame-error',
}

export type RenderFrameDone = {
  readonly state: RenderFrameState.Done
}

export type RenderFrameError = {
  readonly state: RenderFrameState.Error
  readonly message: string
  readonly cause?: unknown
}

export type RenderFrameResult =
  | RenderFrameDone
  | RenderFrameError

const samplerCache = new WeakMap<GPUDevice, GPUSampler>()

function getOrCreateSampler(device: GPUDevice): GPUSampler {
  const cached = samplerCache.get(device)
  if (cached) {
    return cached
  }
  const sampler = device.createSampler({
    label: 'main-texture-sampler',
    magFilter: 'linear',
    minFilter: 'linear',
  })
  samplerCache.set(device, sampler)
  return sampler
}

// パイプライン準備完了状態とロック済みテクスチャから1フレーム描画を実行する
// （LockedTexture のみ受け取ることで、描画側から releaseTexture / destroyTexture を呼べないようにする）
export function renderFrame(
  state: PipelineReady,
  texture: LockedTextureResource
): RenderFrameResult {
  try {
    const sampler = getOrCreateSampler(state.device)

    const bindGroup = state.device.createBindGroup({
      label: 'main-texture-bind-group',
      layout: state.pipeline.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: sampler },
        { binding: 1, resource: texture.view },
      ],
    })

    const commandEncoder = state.device.createCommandEncoder({
      label: 'main-command-encoder',
    })

    const textureView = state.context.getCurrentTexture().createView()

    const renderPass = commandEncoder.beginRenderPass({
      label: 'main-render-pass',
      colorAttachments: [
        {
          view: textureView,
          clearValue: { r: 0.1, g: 0.12, b: 0.18, a: 1.0 },
          loadOp: 'clear',
          storeOp: 'store',
        },
      ],
    })

    renderPass.setPipeline(state.pipeline)
    renderPass.setBindGroup(0, bindGroup)
    renderPass.draw(6)
    renderPass.end()

    state.device.queue.submit([commandEncoder.finish()])

    return {
      state: RenderFrameState.Done,
    }
  } catch (error) {
    return {
      state: RenderFrameState.Error,
      message: error instanceof Error ? error.message : 'Unknown error during rendering',
      cause: error,
    }
  }
}

// テクスチャが無い状態（未読み込み・破棄済み）で背景のみ描画する
export function renderEmptyFrame(state: PipelineReady): RenderFrameResult {
  try {
    const commandEncoder = state.device.createCommandEncoder({
      label: 'empty-command-encoder',
    })

    const textureView = state.context.getCurrentTexture().createView()

    const renderPass = commandEncoder.beginRenderPass({
      label: 'empty-render-pass',
      colorAttachments: [
        {
          view: textureView,
          clearValue: { r: 0.1, g: 0.12, b: 0.18, a: 1.0 },
          loadOp: 'clear',
          storeOp: 'store',
        },
      ],
    })

    renderPass.end()

    state.device.queue.submit([commandEncoder.finish()])

    return {
      state: RenderFrameState.Done,
    }
  } catch (error) {
    return {
      state: RenderFrameState.Error,
      message: error instanceof Error ? error.message : 'Unknown error during empty rendering',
      cause: error,
    }
  }
}

import { runWithErrorScopes } from './error-scope'
import {
  WebGPUContextSetupReady
} from './webgpu-context'

export enum PipelineState {
  ShaderReady = 'shader-ready',
  ShaderCompilationError = 'shader-compilation-error',
  ShaderUnknownError = 'shader-unknown-error',
  RenderPipelineReady = 'render-pipeline-ready',
  RenderPipelineError = 'render-pipeline-error',
  Ready = 'pipeline-ready',
  SetupUnknownError = 'pipeline-setup-unknown-error',
}

// シェーダーモジュールの作成
export type PipelineShaderReady = {
  readonly state: PipelineState.ShaderReady
  readonly adapter: GPUAdapter
  readonly device: GPUDevice
  readonly context: GPUCanvasContext
  readonly textureFormat: GPUTextureFormat
  readonly shaderModule: GPUShaderModule
}

export type PipelineShaderCompilationError = {
  readonly state: PipelineState.ShaderCompilationError
  readonly messages: string[]
}

export type PipelineShaderUnknownError = {
  readonly state: PipelineState.ShaderUnknownError
}

export async function setupShader(state: WebGPUContextSetupReady): Promise<PipelineShaderReady | PipelineShaderCompilationError | PipelineShaderUnknownError> {
  const shaderModule = state.device.createShaderModule({
    label: "main-shader",
    code: /* wgsl */ `
@vertex
fn vsMain(@builtin(vertex_index) idx: u32) -> VertexOut {
  let pos = array<vec2f, 6>(
    vec2f(-0.6,  0.6),
    vec2f(-0.6, -0.6),
    vec2f( 0.6, -0.6),
    vec2f(-0.6,  0.6),
    vec2f( 0.6, -0.6),
    vec2f( 0.6,  0.6)
  );
  let uv = array<vec2f, 6>(
    vec2f(0.0, 0.0),
    vec2f(0.0, 1.0),
    vec2f(1.0, 1.0),
    vec2f(0.0, 0.0),
    vec2f(1.0, 1.0),
    vec2f(1.0, 0.0)
  );
  var out: VertexOut;
  out.position = vec4f(pos[idx], 0.0, 1.0);
  out.uv = uv[idx];
  return out;
}

struct VertexOut {
  @builtin(position) position: vec4f,
  @location(0) uv: vec2f,
};

@group(0) @binding(0) var texSampler: sampler;
@group(0) @binding(1) var tex: texture_2d<f32>;

@fragment
fn fsMain(in: VertexOut) -> @location(0) vec4f {
  return textureSample(tex, texSampler, in.uv);
}
  `,
  })
  const compilationInfo = await shaderModule.getCompilationInfo()
  const errors = compilationInfo.messages.filter((m) => m.type === "error")
  if (errors.length > 0) {
    const errorMessages: string[] = []
    for (const err of errors) {
      const message = `[WGSL Error] ${err.message} (line ${err.lineNum}, col ${err.linePos})`
      errorMessages.push(message)
      console.error(message)
    }
    return {
      state: PipelineState.ShaderCompilationError,
      messages: errorMessages,
    }
  }
  if (!shaderModule) {
    return {
      state: PipelineState.ShaderUnknownError,
    }
  }
  return {
    state: PipelineState.ShaderReady,
    adapter: state.adapter,
    device: state.device,
    context: state.context,
    textureFormat: state.textureFormat,
    shaderModule,
  }
}

// レンダーパイプラインの作成
export type RenderPipelineReady = {
  readonly state: PipelineState.RenderPipelineReady
  readonly adapter: GPUAdapter
  readonly device: GPUDevice
  readonly context: GPUCanvasContext
  readonly textureFormat: GPUTextureFormat
  readonly pipeline: GPURenderPipeline
}

export type RenderPipelineError = {
  readonly state: PipelineState.RenderPipelineError
  readonly message: string
  readonly cause?: unknown
}

export async function setupRenderPipeline(
  state: PipelineShaderReady
): Promise<RenderPipelineReady | RenderPipelineError> {
  const result = await runWithErrorScopes(
    {
      device: state.device,
      scopes: ['validation'],
      fallbackMessage: 'Unknown error during render pipeline creation',
    },
    () => {
      return state.device.createRenderPipeline({
        layout: 'auto',
        vertex: {
          module: state.shaderModule,
          entryPoint: 'vsMain',
        },
        fragment: {
          module: state.shaderModule,
          entryPoint: 'fsMain',
          targets: [{ format: state.textureFormat }],
        },
        primitive: {
          topology: 'triangle-list',
        },
      })
    }
  )

  if (!result.ok) {
    return {
      state: PipelineState.RenderPipelineError,
      message: result.message,
      cause: result.cause,
    }
  }

  return {
    state: PipelineState.RenderPipelineReady,
    adapter: state.adapter,
    device: state.device,
    context: state.context,
    textureFormat: state.textureFormat,
    pipeline: result.value,
  }
}

// パイプラインの一連の初期化処理を行う
export type PipelineReady = {
  readonly state: PipelineState.Ready
  readonly adapter: GPUAdapter
  readonly device: GPUDevice
  readonly context: GPUCanvasContext
  readonly textureFormat: GPUTextureFormat
  readonly pipeline: GPURenderPipeline
}

export type PipelineUnknownError = {
  readonly state: PipelineState.SetupUnknownError
  readonly message: string
  readonly error: unknown
}

export type PipelineInitializingState =
  | PipelineShaderCompilationError
  | PipelineShaderUnknownError
  | RenderPipelineError
  | PipelineUnknownError
  | PipelineReady

export async function setupPipeline(state: WebGPUContextSetupReady): Promise<PipelineInitializingState> {
  try {
    const shaderResult = await setupShader(state)
    if (shaderResult.state !== PipelineState.ShaderReady) {
      return shaderResult
    }

    const renderPipelineResult = await setupRenderPipeline(shaderResult)
    if (renderPipelineResult.state !== PipelineState.RenderPipelineReady) {
      return renderPipelineResult
    }

    return {
      state: PipelineState.Ready,
      adapter: state.adapter,
      device: state.device,
      context: state.context,
      textureFormat: state.textureFormat,
      pipeline: renderPipelineResult.pipeline,
    }
  } catch (error) {
    return {
      state: PipelineState.SetupUnknownError,
      message: error instanceof Error ? error.message : 'Unknown error during pipeline setup',
      error: error,
    }
  }
}

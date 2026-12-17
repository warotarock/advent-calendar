export enum WebGPUState {
  Uninitialized = 'uninitialized',
  AdapterReady = 'adapter-ready',
  AdapterNullObjectError = 'adapter-null-object-error',
  DeviceReady = 'device-ready',
  DeviceNullObjectError = 'device-null-object-error',
  Ready = 'webgpu-ready',
  SetupUnknownError = 'webgpu-setup-unknown-error',
}

// WebGPUの初期化処理の開始状態を作成する
export type WebGPUUninitialized = {
  readonly state: WebGPUState.Uninitialized
}

export function createInitialWebGPUState(): WebGPUUninitialized {
  return {
    state: WebGPUState.Uninitialized,
  }
}

// WebGPUアダプターの取得
export type WebGPUAdapterReady = {
  readonly state: WebGPUState.AdapterReady
  readonly adapter: GPUAdapter
}

export type WebGPUAdapterNullObjectError = {
  readonly state: WebGPUState.AdapterNullObjectError
}

export async function requestAdapter(
  _state: WebGPUUninitialized,
  options?: GPURequestAdapterOptions
): Promise<WebGPUAdapterReady | WebGPUAdapterNullObjectError> {
  const adapter = await navigator.gpu?.requestAdapter(options)
  if (!adapter) {
    return {
      state: WebGPUState.AdapterNullObjectError,
    }
  }
  return {
    state: WebGPUState.AdapterReady,
    adapter,
  }
}

// WebGPUデバイスの取得
export type WebGPUDeviceReady = {
  readonly state: WebGPUState.DeviceReady
  readonly adapter: GPUAdapter
  readonly device: GPUDevice
}

export type WebGPUDeviceNullObjectError = {
  readonly state: WebGPUState.DeviceNullObjectError
}

export async function requestDevice(state: WebGPUAdapterReady): Promise<WebGPUDeviceReady | WebGPUDeviceNullObjectError> {
  const device = await state.adapter.requestDevice()
  if (!device) {
    return {
      state: WebGPUState.DeviceNullObjectError,
    }
  }
  return {
    state: WebGPUState.DeviceReady,
    adapter: state.adapter,
    device,
  }
}

// WebGPUの一連の初期化処理を行う
export type WebGPUReady = {
  readonly state: WebGPUState.Ready
  readonly adapter: GPUAdapter
  readonly device: GPUDevice
}

export type WebGPUSetupUnknownError = {
  readonly state: WebGPUState.SetupUnknownError
  readonly error: unknown
}

export type WebGPUSetupResult =
  | WebGPUAdapterNullObjectError
  | WebGPUDeviceNullObjectError
  | WebGPUSetupUnknownError
  | WebGPUReady

export async function setupWebGPU(state: WebGPUUninitialized): Promise<WebGPUSetupResult> {
  try {
    const adapterResult = await requestAdapter(state)
    if (adapterResult.state !== WebGPUState.AdapterReady) {
      return adapterResult
    }

    const deviceResult = await requestDevice(adapterResult)
    if (deviceResult.state !== WebGPUState.DeviceReady) {
      return deviceResult
    }

    return {
      state: WebGPUState.Ready,
      adapter: deviceResult.adapter,
      device: deviceResult.device,
    }
  } catch (error) {
    return {
      state: WebGPUState.SetupUnknownError,
      error: error,
    }
  }
}

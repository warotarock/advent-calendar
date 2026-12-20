import fs from "node:fs/promises";
import path from "node:path";

export const DEFAULT_OUTPUT_DIR = path.resolve(
  process.env.SDCPP_OUTPUT_DIR ?? "./output"
);

export const DEFAULT_SDCPP_GEN_URL =
  process.env.SDCPP_GEN_URL ?? "http://127.0.0.1:3001";
export const DEFAULT_SDCPP_POST_URL =
  process.env.SDCPP_POST_URL ?? "http://127.0.0.1:3002";
export const DEFAULT_POSTPROCESS_PROMPT =
  process.env.SDCPP_POSTPROCESS_PROMPT ?? "Convert to 3D pixel art.";
export const DEFAULT_POLL_INTERVAL_MS = process.env.SDCPP_POLL_INTERVAL_MS
  ? parseInt(process.env.SDCPP_POLL_INTERVAL_MS, 10)
  : 1000;
export const DEFAULT_JOB_TIMEOUT_MS = process.env.SDCPP_JOB_TIMEOUT_MS
  ? parseInt(process.env.SDCPP_JOB_TIMEOUT_MS, 10)
  : 300_000;
const CANCEL_REQUEST_TIMEOUT_MS = 5_000;
const ALLOWED_CONFIG_KEYS = new Set(["outputDir", "postProcessPrompt"]);

export interface ServerConfig {
  outputDir: string;
  postProcessPrompt: string;
  configFilePath?: string;
}

export interface ServerConfigFile {
  outputDir?: string;
  postProcessPrompt?: string;
}

let currentServerConfig: ServerConfig = {
  outputDir: DEFAULT_OUTPUT_DIR,
  postProcessPrompt: DEFAULT_POSTPROCESS_PROMPT,
};

export function getServerConfig(): ServerConfig {
  return { ...currentServerConfig };
}

export function setServerConfig(config: Partial<ServerConfig>): ServerConfig {
  if (typeof config.outputDir === "string" && config.outputDir.trim() !== "") {
    currentServerConfig.outputDir = path.resolve(config.outputDir.trim());
  }
  if (typeof config.postProcessPrompt === "string") {
    currentServerConfig.postProcessPrompt = config.postProcessPrompt;
  }
  if (config.configFilePath !== undefined) {
    currentServerConfig.configFilePath = config.configFilePath;
  }
  return getServerConfig();
}

export function resetServerConfig(): ServerConfig {
  currentServerConfig = {
    outputDir: DEFAULT_OUTPUT_DIR,
    postProcessPrompt: DEFAULT_POSTPROCESS_PROMPT,
  };
  return getServerConfig();
}

export async function loadServerConfigFile(
  configPath: string
): Promise<ServerConfig> {
  const resolvedConfigPath = path.resolve(configPath);
  const rawContent = await fs.readFile(resolvedConfigPath, "utf-8");
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawContent);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    throw new Error(
      `設定ファイルのJSON解析に失敗しました (${resolvedConfigPath}): ${msg}`
    );
  }

  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    throw new Error(
      `設定ファイルはJSONオブジェクトである必要があります (${resolvedConfigPath})`
    );
  }

  const obj = parsed as Record<string, unknown>;
  const unknownKeys = Object.keys(obj).filter(
    (key) => !ALLOWED_CONFIG_KEYS.has(key)
  );
  if (unknownKeys.length > 0) {
    console.error(
      `警告: 設定ファイル (${resolvedConfigPath}) に未定義のキーが含まれています: ${unknownKeys.join(", ")}`
    );
  }

  const updates: Partial<ServerConfig> = {
    configFilePath: resolvedConfigPath,
  };

  if (obj.outputDir !== undefined) {
    if (typeof obj.outputDir !== "string" || obj.outputDir.trim() === "") {
      throw new Error(
        "設定ファイルの outputDir は空でない文字列である必要があります"
      );
    }
    updates.outputDir = path.resolve(
      path.dirname(resolvedConfigPath),
      obj.outputDir.trim()
    );
  }

  if (obj.postProcessPrompt !== undefined) {
    if (typeof obj.postProcessPrompt !== "string") {
      throw new Error(
        "設定ファイルの postProcessPrompt は文字列である必要があります"
      );
    }
    updates.postProcessPrompt = obj.postProcessPrompt;
  }

  return setServerConfig(updates);
}

export function parseCliArgs(argv: string[]): {
  stdio: boolean;
  configPath?: string;
} {
  let stdio = false;
  let configPath: string | undefined;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--stdio") {
      stdio = true;
    } else if (arg === "--config" || arg === "-c") {
      const next = argv[i + 1];
      if (!next || next.startsWith("-")) {
        throw new Error(
          `${arg} オプションには設定ファイルのパスを指定してください`
        );
      }
      configPath = next;
      i++;
    } else if (arg.startsWith("--config=")) {
      const val = arg.slice("--config=".length).trim();
      if (!val) {
        throw new Error(
          "--config= オプションには設定ファイルのパスを指定してください"
        );
      }
      configPath = val;
    } else if (arg.startsWith("-c=")) {
      const val = arg.slice("-c=".length).trim();
      if (!val) {
        throw new Error(
          "-c= オプションには設定ファイルのパスを指定してください"
        );
      }
      configPath = val;
    } else if (arg.startsWith("-")) {
      throw new Error(`不明なオプションです: ${arg}`);
    } else if (configPath === undefined) {
      configPath = arg;
    }
  }

  return { stdio, configPath };
}

export interface SdcppProgressInfo {
  stage: "generation" | "postprocess";
  completed: number;
  total: number;
  message: string;
}

export interface GenerateImageOptions {
  prompt: string;
  width: number;
  height: number;
  negativePrompt?: string;
  steps?: number;
  cfgScale?: number;
}

export interface GenerateImageContext {
  outputDir?: string;
  requestDate?: Date;
  genServerUrl?: string;
  postServerUrl?: string;
  postProcessPrompt?: string;
  pollIntervalMs?: number;
  timeoutMs?: number;
  fetchFn?: typeof globalThis.fetch;
  signal?: AbortSignal;
  onProgress?: (info: SdcppProgressInfo) => void | Promise<void>;
}

interface SdcppJobImage {
  b64_json?: string;
  mime_type?: string;
}

interface SdcppJobResponse {
  id?: string;
  job_id?: string;
  status?: string;
  poll_url?: string;
  output_format?: string;
  progress?: {
    completed?: number;
    total?: number;
    stage?: string;
  };
  images?: SdcppJobImage[];
  data?: SdcppJobImage[];
  result?: {
    output_format?: string;
    images?: SdcppJobImage[];
    data?: SdcppJobImage[];
  };
  error?: string | { message?: string };
  message?: string;
}

let isGeneratingImage = false;

function stripDataUriPrefix(b64: string): string {
  return b64.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/i, "").trim();
}

function extractImageFromJob(
  pollData: SdcppJobResponse
): { base64: string; mimeType: string } | null {
  const imageEntry =
    pollData.result?.images?.[0] ??
    pollData.images?.[0] ??
    pollData.result?.data?.[0] ??
    pollData.data?.[0];

  const raw = imageEntry?.b64_json;
  if (typeof raw !== "string" || raw.trim() === "") {
    return null;
  }

  const dataUriMatch = raw.match(/^data:(image\/[a-zA-Z0-9+.-]+);base64,/i);
  const format = pollData.result?.output_format ?? pollData.output_format;
  const mimeType =
    imageEntry?.mime_type ??
    dataUriMatch?.[1] ??
    (format ? `image/${format}` : "image/png");

  return {
    base64: stripDataUriPrefix(raw),
    mimeType,
  };
}

function sleepWithAbort(ms: number, signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) {
    return Promise.reject(new Error("リクエストがキャンセルされました"));
  }
  return new Promise<void>((resolve, reject) => {
    const onAbort = () => {
      clearTimeout(timer);
      reject(new Error("リクエストがキャンセルされました"));
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, Math.max(0, ms));
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

function createRequestSignal(
  timeoutMs: number,
  signal?: AbortSignal
): { combinedSignal: AbortSignal; timeoutSignal: AbortSignal } {
  const timeoutSignal = AbortSignal.timeout(Math.max(1, timeoutMs));
  const combinedSignal = signal
    ? AbortSignal.any([signal, timeoutSignal])
    : timeoutSignal;
  return { combinedSignal, timeoutSignal };
}

async function parseJsonResponse<T>(
  res: Response,
  stageLabel: string,
  actionLabel: string
): Promise<T> {
  try {
    return (await res.json()) as T;
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err);
    throw new Error(
      `${stageLabel} ${actionLabel}のJSON解析に失敗しました: ${detail}`
    );
  }
}

async function cancelSdcppJob(
  fetchFn: typeof globalThis.fetch,
  cleanBaseUrl: string,
  jobId: string
): Promise<void> {
  try {
    await fetchFn(
      `${cleanBaseUrl}/sdcpp/v1/jobs/${encodeURIComponent(jobId)}/cancel`,
      {
        method: "POST",
        signal: AbortSignal.timeout(CANCEL_REQUEST_TIMEOUT_MS),
      }
    );
  } catch {
    // キャンセル通知失敗時は後続のエラー返却を優先
  }
}

function resolvePollUrl(cleanBaseUrl: string, pollPathOrUrl: string): string {
  const base = new URL(`${cleanBaseUrl}/`);
  let resolved: URL;
  try {
    resolved = new URL(pollPathOrUrl, base);
  } catch {
    throw new Error(`不正な poll_url です: ${pollPathOrUrl}`);
  }
  if (resolved.origin !== base.origin) {
    throw new Error(
      `許可されていない poll_url のオリジンです: ${resolved.origin}`
    );
  }
  return resolved.toString();
}

function formatErrorDetail(
  pollData: SdcppJobResponse,
  fallback: string
): string {
  if (typeof pollData.error === "string" && pollData.error) {
    return pollData.error;
  }
  if (typeof pollData.error === "object" && pollData.error !== null) {
    return pollData.error.message ?? JSON.stringify(pollData.error);
  }
  return pollData.message ?? fallback;
}

/**
 * stable-diffusion.cpp Native非同期API (/sdcpp/v1/img_gen) にジョブを投入し、
 * ポーリングで完了を待ってBase64画像データを取得します。
 */
async function runSdcppJob(params: {
  stageLabel: string;
  stage: "generation" | "postprocess";
  baseUrl: string;
  payload: Record<string, unknown>;
  pollIntervalMs: number;
  timeoutMs: number;
  fetchFn: typeof globalThis.fetch;
  signal?: AbortSignal;
  onProgress?: (info: SdcppProgressInfo) => void | Promise<void>;
}): Promise<{ base64: string; mimeType: string }> {
  const {
    stageLabel,
    stage,
    baseUrl,
    payload,
    pollIntervalMs,
    timeoutMs,
    fetchFn,
    signal,
    onProgress,
  } = params;
  const cleanBaseUrl = baseUrl.replace(/\/+$/, "");
  const stageBaseProgress = stage === "generation" ? 0 : 50;

  if (signal?.aborted) {
    throw new Error(`${stageLabel}: リクエストがキャンセルされました`);
  }

  const startedAt = Date.now();
  const submitSignal = createRequestSignal(timeoutMs, signal);

  let submitRes: Response;
  try {
    submitRes = await fetchFn(`${cleanBaseUrl}/sdcpp/v1/img_gen`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: submitSignal.combinedSignal,
    });
  } catch (err) {
    if (signal?.aborted) {
      throw new Error(`${stageLabel}: リクエストがキャンセルされました`);
    }
    if (submitSignal.timeoutSignal.aborted) {
      throw new Error(`${stageLabel}: タイムアウトしました (${timeoutMs}ms)`);
    }
    const detail = err instanceof Error ? err.message : String(err);
    throw new Error(
      `${stageLabel} (${cleanBaseUrl}) への接続に失敗しました: ${detail}`
    );
  }

  if (!submitRes.ok) {
    const errText = await submitRes.text().catch(() => "");
    throw new Error(
      `${stageLabel} ジョブ投入に失敗しました (HTTP ${submitRes.status}): ${
        errText || submitRes.statusText
      }`
    );
  }

  const submitData = await parseJsonResponse<SdcppJobResponse>(
    submitRes,
    stageLabel,
    "ジョブ投入応答"
  );
  const jobId = submitData.id ?? submitData.job_id;
  if (!jobId) {
    throw new Error(`${stageLabel}: ジョブIDがレスポンスに含まれていません`);
  }

  const pollUrl = resolvePollUrl(
    cleanBaseUrl,
    submitData.poll_url ?? `/sdcpp/v1/jobs/${encodeURIComponent(jobId)}`
  );

  while (true) {
    if (signal?.aborted) {
      await cancelSdcppJob(fetchFn, cleanBaseUrl, jobId);
      throw new Error(`${stageLabel}: リクエストがキャンセルされました`);
    }

    const remainingBeforePoll = timeoutMs - (Date.now() - startedAt);
    if (remainingBeforePoll <= 0) {
      await cancelSdcppJob(fetchFn, cleanBaseUrl, jobId);
      throw new Error(`${stageLabel}: タイムアウトしました (${timeoutMs}ms)`);
    }

    const pollSignal = createRequestSignal(remainingBeforePoll, signal);
    let pollRes: Response;
    try {
      pollRes = await fetchFn(pollUrl, {
        method: "GET",
        signal: pollSignal.combinedSignal,
      });
    } catch (err) {
      if (signal?.aborted) {
        await cancelSdcppJob(fetchFn, cleanBaseUrl, jobId);
        throw new Error(`${stageLabel}: リクエストがキャンセルされました`);
      }
      if (pollSignal.timeoutSignal.aborted) {
        await cancelSdcppJob(fetchFn, cleanBaseUrl, jobId);
        throw new Error(`${stageLabel}: タイムアウトしました (${timeoutMs}ms)`);
      }
      const detail = err instanceof Error ? err.message : String(err);
      throw new Error(
        `${stageLabel} 進捗確認の通信に失敗しました: ${detail}`
      );
    }

    if (!pollRes.ok) {
      const errText = await pollRes.text().catch(() => "");
      throw new Error(
        `${stageLabel} 進捗確認に失敗しました (HTTP ${pollRes.status}): ${
          errText || pollRes.statusText
        }`
      );
    }

    const pollData = await parseJsonResponse<SdcppJobResponse>(
      pollRes,
      stageLabel,
      "進捗確認応答"
    );
    const status = String(pollData.status ?? "").toLowerCase();

    if (status === "completed") {
      const image = extractImageFromJob(pollData);
      if (!image) {
        throw new Error(
          `${stageLabel}: 完了応答に画像データが含まれていません`
        );
      }
      if (onProgress) {
        await onProgress({
          stage,
          completed: stageBaseProgress + 50,
          total: 100,
          message: `${stageLabel} 完了`,
        });
      }
      return image;
    }

    if (
      status === "failed" ||
      status === "cancelled" ||
      status === "canceled" ||
      status === "error"
    ) {
      const detail = formatErrorDetail(pollData, status);
      throw new Error(
        `${stageLabel} ジョブが終了しました (${status}): ${detail}`
      );
    }

    if (
      status === "queued" ||
      status === "generating" ||
      status === "running" ||
      status === "pending" ||
      status === "processing"
    ) {
      if (
        onProgress &&
        typeof pollData.progress?.completed === "number" &&
        typeof pollData.progress?.total === "number" &&
        pollData.progress.total > 0
      ) {
        const ratio = Math.min(
          1,
          Math.max(0, pollData.progress.completed / pollData.progress.total)
        );
        await onProgress({
          stage,
          completed: stageBaseProgress + Math.round(ratio * 50),
          total: 100,
          message: `${stageLabel}: ${status} (${pollData.progress.completed}/${pollData.progress.total})`,
        });
      }

      const remaining = timeoutMs - (Date.now() - startedAt);
      if (remaining <= 0) {
        await cancelSdcppJob(fetchFn, cleanBaseUrl, jobId);
        throw new Error(`${stageLabel}: タイムアウトしました (${timeoutMs}ms)`);
      }

      try {
        await sleepWithAbort(Math.min(pollIntervalMs, remaining), signal);
      } catch (err) {
        await cancelSdcppJob(fetchFn, cleanBaseUrl, jobId);
        const detail = err instanceof Error ? err.message : String(err);
        throw new Error(`${stageLabel}: ${detail}`);
      }
      continue;
    }

    throw new Error(
      `${stageLabel}: 未知のジョブステータスを受け取りました (${String(pollData.status)})`
    );
  }
}

function formatLocalTimestamp(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  const yyyy = date.getFullYear();
  const mm = pad(date.getMonth() + 1);
  const dd = pad(date.getDate());
  const hh = pad(date.getHours());
  const min = pad(date.getMinutes());
  const ss = pad(date.getSeconds());
  return `${yyyy}-${mm}-${dd}-${hh}${min}${ss}`;
}

async function saveOutputImage(
  outputDir: string,
  timestamp: string,
  stageNumber: 1 | 2,
  base64Data: string
): Promise<string> {
  await fs.mkdir(outputDir, { recursive: true });
  const buffer = Buffer.from(base64Data, "base64");

  for (let suffix = 0; ; suffix++) {
    const fileName =
      suffix === 0
        ? `${timestamp}-${stageNumber}.png`
        : `${timestamp}-${stageNumber}-${suffix}.png`;
    const filePath = path.join(outputDir, fileName);
    try {
      await fs.writeFile(filePath, buffer, { flag: "wx" });
      return filePath;
    } catch (err) {
      if (
        typeof err === "object" &&
        err !== null &&
        "code" in err &&
        err.code === "EEXIST"
      ) {
        continue;
      }
      throw err;
    }
  }
}

/**
 * 2段階の stable-diffusion.cpp サーバー（生成用:3001 → 編集モデルポストプロセス用:3002）を
 * 直列連携させて画像を生成し、MCP ImageContent として返却します。
 */
export async function handleGenerateImage(
  args: GenerateImageOptions,
  context: GenerateImageContext = {}
) {
  if (isGeneratingImage) {
    return {
      content: [
        {
          type: "text" as const,
          text: "現在別の画像生成リクエストを処理中です。完了後に再度実行してください。",
        },
      ],
      isError: true as const,
    };
  }

  isGeneratingImage = true;
  try {
    const outputDir = context.outputDir ?? getServerConfig().outputDir;
    const timestamp = formatLocalTimestamp(context.requestDate ?? new Date());
    const genServerUrl = context.genServerUrl ?? DEFAULT_SDCPP_GEN_URL;
    const postServerUrl = context.postServerUrl ?? DEFAULT_SDCPP_POST_URL;
    const postProcessPrompt =
      context.postProcessPrompt ?? getServerConfig().postProcessPrompt;
    const pollIntervalMs =
      typeof context.pollIntervalMs === "number" &&
      Number.isFinite(context.pollIntervalMs) &&
      context.pollIntervalMs >= 0
        ? context.pollIntervalMs
        : Number.isFinite(DEFAULT_POLL_INTERVAL_MS) &&
            DEFAULT_POLL_INTERVAL_MS >= 0
          ? DEFAULT_POLL_INTERVAL_MS
          : 1000;
    const timeoutMs =
      typeof context.timeoutMs === "number" &&
      Number.isFinite(context.timeoutMs) &&
      context.timeoutMs > 0
        ? context.timeoutMs
        : Number.isFinite(DEFAULT_JOB_TIMEOUT_MS) && DEFAULT_JOB_TIMEOUT_MS > 0
          ? DEFAULT_JOB_TIMEOUT_MS
          : 300_000;
    const fetchFn = context.fetchFn ?? globalThis.fetch;

    const stage1Result = await runSdcppJob({
      stageLabel: "1段目 (画像生成サーバー)",
      stage: "generation",
      baseUrl: genServerUrl,
      payload: {
        prompt: args.prompt,
        negative_prompt: args.negativePrompt ?? "",
        width: args.width,
        height: args.height,
        sample_params: {
          sample_steps: args.steps ?? 4,
          guidance: {
            txt_cfg: args.cfgScale ?? 1.0,
          },
        },
        output_format: "png",
      },
      pollIntervalMs,
      timeoutMs,
      fetchFn,
      signal: context.signal,
      onProgress: context.onProgress,
    });
    await saveOutputImage(outputDir, timestamp, 1, stage1Result.base64);

    const stage2Result = await runSdcppJob({
      stageLabel: "2段目 (ポストプロセスサーバー)",
      stage: "postprocess",
      baseUrl: postServerUrl,
      payload: {
        prompt: postProcessPrompt,
        negative_prompt: "",
        width: args.width,
        height: args.height,
        ref_images: [stage1Result.base64],
        sample_params: {
          sample_steps: 4,
          guidance: {
            txt_cfg: 1.0,
          },
        },
        output_format: "png",
      },
      pollIntervalMs,
      timeoutMs,
      fetchFn,
      signal: context.signal,
      onProgress: context.onProgress,
    });
    await saveOutputImage(outputDir, timestamp, 2, stage2Result.base64);

    return {
      content: [
        {
          type: "image" as const,
          data: stage2Result.base64,
          mimeType: stage2Result.mimeType,
        },
      ],
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return {
      content: [
        {
          type: "text" as const,
          text: `画像生成エラー: ${message}`,
        },
      ],
      isError: true as const,
    };
  } finally {
    isGeneratingImage = false;
  }
}

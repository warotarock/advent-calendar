import { createMcpExpressApp } from "@modelcontextprotocol/express";
import { toNodeHandler } from "@modelcontextprotocol/node";
import { createMcpHandler, McpServer } from "@modelcontextprotocol/server";
import { serveStdio } from "@modelcontextprotocol/server/stdio";
import * as z from "zod/v4";
import {
  getServerConfig,
  handleGenerateImage,
  loadServerConfigFile,
  parseCliArgs,
} from "./handlers.js";

const SERVER_INFO = {
  name: "sdcpp-mcp-server",
  version: "1.0.0",
};

// ---------- ファクトリ（リクエストごとに新しい McpServer） ----------

function createImageServer(): McpServer {
  const server = new McpServer(SERVER_INFO);

  server.registerTool(
    "generate_image",
    {
      description:
        "2段階のstable-diffusion.cppサーバー（生成用・ポストプロセス用）を連携させて画像を生成し、最終画像を返します。",
      inputSchema: z.object({
        prompt: z.string().min(1).describe("生成する画像のプロンプト（必須）"),
        width: z
          .number()
          .int()
          .positive()
          .max(512)
          .describe("生成する画像の幅（px、1〜512、必須）"),
        height: z
          .number()
          .int()
          .positive()
          .max(512)
          .describe("生成する画像の高さ（px、1〜512、必須）"),
        negativePrompt: z
          .string()
          .optional()
          .default("")
          .describe("ネガティブプロンプト（省略時は空文字）"),
        steps: z
          .number()
          .int()
          .min(1)
          .max(50)
          .optional()
          .default(4)
          .describe("1段目生成のサンプリングステップ数（1〜50、省略時は4）"),
        cfgScale: z
          .number()
          .positive()
          .max(10.0)
          .optional()
          .default(1.0)
          .describe("1段目生成のCFGスケール（最大10.0、省略時は1.0）"),
      }),
    },
    async (args, ctx) => {
      const progressToken = ctx?.mcpReq?._meta?.progressToken;
      return handleGenerateImage(args, {
        signal: ctx?.mcpReq?.signal,
        onProgress:
          progressToken !== undefined
            ? async (info) => {
                try {
                  await ctx.mcpReq.notify({
                    method: "notifications/progress",
                    params: {
                      progressToken,
                      progress: info.completed,
                      total: info.total,
                      message: info.message,
                    },
                  });
                } catch {
                  // 進捗通知の失敗は生成処理を止めない
                }
              }
            : undefined,
      });
    }
  );

  return server;
}

// ---------- HTTP（推奨） ----------

const mcpHandler = createMcpHandler(() => createImageServer());

function startHttp(port: number) {
  // DNS rebinding 対策付き Express（localhost 既定）
  const app = createMcpExpressApp();
  const node = toNodeHandler(mcpHandler);

  // ヘルスチェック（任意）
  app.get("/", (_req: unknown, res: { json: (body: unknown) => void }) => {
    res.json({
      status: "ok",
      server: SERVER_INFO.name,
      version: SERVER_INFO.version,
      mcpEndpoint: "/mcp",
      tools: ["generate_image"],
    });
  });

  // すべての MCP リクエストはここ（POST 中心、仕様に応じて GET 等も）
  app.all(
    "/mcp",
    (
      req: Parameters<typeof node>[0] & { body?: unknown },
      res: Parameters<typeof node>[1]
    ) => {
      void node(req, res, req.body);
    }
  );

  const server = app.listen(port, () => {
    const config = getServerConfig();
    console.error(`sdcpp MCP Server (HTTP) on http://127.0.0.1:${port}/mcp`);
    if (config.configFilePath) {
      console.error(`Config File: ${config.configFilePath}`);
    }
    console.error(`Output Directory: ${config.outputDir}`);
    console.error(`Post-Process Prompt: ${config.postProcessPrompt}`);
  });

  let shuttingDown = false;
  const shutdown = async () => {
    if (shuttingDown) {
      return;
    }
    shuttingDown = true;
    try {
      await mcpHandler.close();
      await new Promise<void>((resolve) => {
        server.close(() => resolve());
      });
      process.exit(0);
    } catch (err) {
      console.error("Shutdown error:", err);
      process.exit(1);
    }
  };
  process.on("SIGINT", () => void shutdown());
  process.on("SIGTERM", () => void shutdown());
}

// ---------- stdio（ローカルホスト用・任意） ----------

async function startStdio(): Promise<void> {
  console.error("sdcpp MCP server running on stdio");
  await serveStdio(() => createImageServer());
}

function parsePort(raw: string | undefined): number {
  if (raw === undefined || raw.trim() === "") {
    return 3000;
  }
  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed)) {
    throw new Error(`環境変数 PORT が不正です: ${raw}`);
  }
  const port = Number(trimmed);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error(`環境変数 PORT は 1〜65535 の範囲で指定してください: ${raw}`);
  }
  return port;
}

// ---------- main ----------

async function main() {
  const { stdio, configPath } = parseCliArgs(process.argv.slice(2));
  if (configPath) {
    await loadServerConfigFile(configPath);
  }

  if (stdio) {
    await startStdio();
  } else {
    const port = parsePort(process.env.PORT);
    startHttp(port);
  }
}

main().catch((err) => {
  console.error("Fatal error:", err);
  process.exit(1);
});

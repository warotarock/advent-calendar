import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, it, afterEach } from "node:test";
import {
  handleGenerateImage,
  loadServerConfigFile,
  parseCliArgs,
  resetServerConfig,
  type SdcppProgressInfo,
} from "./handlers.js";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("parseCliArgs", () => {
  it("parses --stdio and --config options", () => {
    assert.deepEqual(parseCliArgs(["--stdio", "--config", "config.json"]), {
      stdio: true,
      configPath: "config.json",
    });
    assert.deepEqual(parseCliArgs(["-c=my.json"]), {
      stdio: false,
      configPath: "my.json",
    });
    assert.deepEqual(parseCliArgs(["--config=alt.json"]), {
      stdio: false,
      configPath: "alt.json",
    });
  });

  it("throws when --config has no value", () => {
    assert.throws(() => parseCliArgs(["--config"]));
  });

  it("throws on unknown option flags", () => {
    assert.throws(() => parseCliArgs(["--port", "8080"]), /不明なオプション/);
    assert.throws(() => parseCliArgs(["--unknown"]), /不明なオプション/);
  });
});

describe("loadServerConfigFile", () => {
  afterEach(() => {
    resetServerConfig();
  });

  it("loads outputDir and postProcessPrompt relative to config file", async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "sdcpp-cfg-"));
    const cfgPath = path.join(tmpDir, "config.json");
    await fs.writeFile(
      cfgPath,
      JSON.stringify({
        outputDir: "./images",
        postProcessPrompt: "Make it watercolor.",
      }),
      "utf-8"
    );

    try {
      const cfg = await loadServerConfigFile(cfgPath);
      assert.equal(cfg.outputDir, path.join(tmpDir, "images"));
      assert.equal(cfg.postProcessPrompt, "Make it watercolor.");
      assert.equal(cfg.configFilePath, cfgPath);
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  });

  it("throws on invalid JSON", async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "sdcpp-cfg-bad-"));
    const cfgPath = path.join(tmpDir, "bad.json");
    await fs.writeFile(cfgPath, "{not-json", "utf-8");

    try {
      await assert.rejects(() => loadServerConfigFile(cfgPath));
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  });
});

describe("handleGenerateImage", () => {
  it("runs 2-stage generation, saves PNGs, reports progress, and returns final image", async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "sdcpp-gen-"));
    const stage1B64 = Buffer.from("stage1-png").toString("base64");
    const stage2B64 = Buffer.from("stage2-png").toString("base64");
    const progressEvents: SdcppProgressInfo[] = [];
    const calls: string[] = [];

    const mockFetch: typeof globalThis.fetch = async (input) => {
      const url = String(input);
      calls.push(url);

      if (url === "http://gen.local/sdcpp/v1/img_gen") {
        return jsonResponse({ id: "job-1" });
      }
      if (url === "http://gen.local/sdcpp/v1/jobs/job-1") {
        return jsonResponse({
          status: "completed",
          output_format: "png",
          result: { images: [{ b64_json: stage1B64 }] },
        });
      }
      if (url === "http://post.local/sdcpp/v1/img_gen") {
        return jsonResponse({ id: "job-2" });
      }
      if (url === "http://post.local/sdcpp/v1/jobs/job-2") {
        return jsonResponse({
          status: "completed",
          output_format: "png",
          result: { images: [{ b64_json: stage2B64 }] },
        });
      }
      throw new Error(`Unexpected URL: ${url}`);
    };

    try {
      const result = await handleGenerateImage(
        { prompt: "a cute cat", width: 512, height: 512 },
        {
          outputDir: tmpDir,
          requestDate: new Date(2026, 11, 20, 12, 34, 56),
          genServerUrl: "http://gen.local",
          postServerUrl: "http://post.local",
          pollIntervalMs: 0,
          timeoutMs: 5000,
          fetchFn: mockFetch,
          onProgress: (info) => {
            progressEvents.push(info);
          },
        }
      );

      assert.equal("isError" in result && result.isError, false);
      assert.deepEqual(result.content, [
        { type: "image", data: stage2B64, mimeType: "image/png" },
      ]);
      assert.equal(calls.length, 4);
      assert.equal(progressEvents.length, 2);

      const file1 = await fs.readFile(path.join(tmpDir, "2026-12-20-123456-1.png"));
      const file2 = await fs.readFile(path.join(tmpDir, "2026-12-20-123456-2.png"));
      assert.equal(file1.toString(), "stage1-png");
      assert.equal(file2.toString(), "stage2-png");
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  });

  it("returns isError when submit fails with HTTP error", async () => {
    const mockFetch: typeof globalThis.fetch = async () =>
      new Response("server busy", { status: 503, statusText: "Service Unavailable" });

    const result = await handleGenerateImage(
      { prompt: "test", width: 256, height: 256 },
      {
        genServerUrl: "http://gen.local",
        postServerUrl: "http://post.local",
        fetchFn: mockFetch,
      }
    );

    assert.equal("isError" in result && result.isError, true);
    assert.equal(result.content[0].type, "text");
    assert.match(result.content[0].text, /HTTP 503/);
  });

  it("returns isError when job status is failed", async () => {
    const mockFetch: typeof globalThis.fetch = async (input) => {
      const url = String(input);
      if (url.endsWith("/sdcpp/v1/img_gen")) {
        return jsonResponse({ id: "job-fail" });
      }
      return jsonResponse({ status: "failed", error: "OOM" });
    };

    const result = await handleGenerateImage(
      { prompt: "test", width: 256, height: 256 },
      {
        genServerUrl: "http://gen.local",
        postServerUrl: "http://post.local",
        pollIntervalMs: 0,
        fetchFn: mockFetch,
      }
    );

    assert.equal("isError" in result && result.isError, true);
    assert.equal(result.content[0].type, "text");
    assert.match(result.content[0].text, /OOM/);
  });

  it("cancels job on AbortSignal", async () => {
    const controller = new AbortController();
    let cancelled = false;

    const mockFetch: typeof globalThis.fetch = async (input) => {
      const url = String(input);
      if (url.endsWith("/cancel")) {
        cancelled = true;
        return jsonResponse({ status: "cancelled" });
      }
      if (url.endsWith("/sdcpp/v1/img_gen")) {
        return jsonResponse({ id: "job-abort" });
      }
      controller.abort();
      return jsonResponse({ status: "running" });
    };

    const result = await handleGenerateImage(
      { prompt: "test", width: 256, height: 256 },
      {
        genServerUrl: "http://gen.local",
        postServerUrl: "http://post.local",
        pollIntervalMs: 50,
        signal: controller.signal,
        fetchFn: mockFetch,
      }
    );

    assert.equal("isError" in result && result.isError, true);
    assert.equal(cancelled, true);
  });

  it("rejects poll_url pointing to a different origin", async () => {
    const mockFetch: typeof globalThis.fetch = async (input) => {
      const url = String(input);
      if (url.endsWith("/sdcpp/v1/img_gen")) {
        return jsonResponse({
          id: "job-ssrf",
          poll_url: "http://evil.example/steal",
        });
      }
      throw new Error(`Should not fetch external URL: ${url}`);
    };

    const result = await handleGenerateImage(
      { prompt: "test", width: 256, height: 256 },
      {
        genServerUrl: "http://gen.local",
        postServerUrl: "http://post.local",
        fetchFn: mockFetch,
      }
    );

    assert.equal("isError" in result && result.isError, true);
    assert.equal(result.content[0].type, "text");
    assert.match(result.content[0].text, /許可されていない poll_url のオリジン/);
  });

  it("times out when fetch hangs and releases the lock", async () => {
    const hangingFetch: typeof globalThis.fetch = async (_input, init) => {
      return await new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener(
          "abort",
          () => reject(init.signal?.reason ?? new Error("aborted")),
          { once: true }
        );
      });
    };

    const first = await handleGenerateImage(
      { prompt: "test", width: 256, height: 256 },
      {
        genServerUrl: "http://gen.local",
        postServerUrl: "http://post.local",
        timeoutMs: 50,
        fetchFn: hangingFetch,
      }
    );

    assert.equal("isError" in first && first.isError, true);
    assert.equal(first.content[0].type, "text");
    assert.match(first.content[0].text, /タイムアウトしました/);

    // ロックが解放されており、次のリクエストが「処理中」エラーにならないこと
    const second = await handleGenerateImage(
      { prompt: "test2", width: 256, height: 256 },
      {
        genServerUrl: "http://gen.local",
        postServerUrl: "http://post.local",
        fetchFn: async () => new Response("err", { status: 500 }),
      }
    );
    assert.equal("isError" in second && second.isError, true);
    assert.equal(second.content[0].type, "text");
    assert.match(second.content[0].text, /HTTP 500/);
  });

  it("returns contextual error when response JSON is invalid", async () => {
    const mockFetch: typeof globalThis.fetch = async () =>
      new Response("<html>bad gateway</html>", {
        status: 200,
        headers: { "Content-Type": "text/html" },
      });

    const result = await handleGenerateImage(
      { prompt: "test", width: 256, height: 256 },
      {
        genServerUrl: "http://gen.local",
        postServerUrl: "http://post.local",
        fetchFn: mockFetch,
      }
    );

    assert.equal("isError" in result && result.isError, true);
    assert.equal(result.content[0].type, "text");
    assert.match(result.content[0].text, /JSON解析に失敗しました/);
  });
});

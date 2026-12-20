import { afterEach, expect, test } from "bun:test";
import { sendTextTurn } from "../src/lib/api";
import { ReplyAudio } from "../src/lib/replyAudio";

const original = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = original;
});

const result = {
  turn_id: "one",
  transcript: "Hi",
  reply_text: "Welcome!",
  audio_url: "/audio",
  tts_provider: "deepgram",
};

function simulate(events: unknown[]) {
  const calls: string[] = [];
  const data = new TextEncoder().encode(events.map((e) => JSON.stringify(e) + "\n").join(""));
  globalThis.fetch = (async (url: string) => {
    calls.push(url);
    return new Response(
      new ReadableStream({
        start(controller) {
          for (const byte of data) controller.enqueue(Uint8Array.of(byte));
          controller.close();
        },
      }),
      { headers: { "content-type": "application/x-ndjson" } },
    );
  }) as typeof fetch;
  return calls;
}

function send() {
  const received: string[] = [];
  const promise = sendTextTurn("abc", "Hi", {
    signal: new AbortController().signal,
    onAudio: (pcm) => received.push(pcm),
    onText: (text, reply) => received.push(reply || text),
    onFallback: () => received.push("fallback"),
  });
  return { promise, received };
}

test("split UTF-8 and packet boundaries preserve order", async () => {
  const calls = simulate([
    { transcript: "Hi" },
    { reply: "It’s sunny." },
    { audio: "AAE=" },
    { fallback: true },
    { result },
  ]);
  const { promise, received } = send();
  expect(await promise).toEqual(result);
  expect(received).toEqual(["Hi", "It’s sunny.", "AAE=", "fallback"]);
  expect(calls[0]).toEndWith("/turns/text?stream=true");
});

test("an interrupted stream fails once without resubmitting", async () => {
  const calls = simulate([{ audio: "AAE=" }]);
  await expect(send().promise).rejects.toMatchObject({ code: "STREAM_ERROR" });
  expect(calls.length).toBe(1);
});

test("normal JSON works with streaming on or off", async () => {
  const urls: string[] = [];
  globalThis.fetch = (async (url: string) => {
    urls.push(url);
    return Response.json(result);
  }) as typeof fetch;
  expect(await sendTextTurn("abc", "Hi")).toEqual(result);
  expect(urls[0]).toEndWith("/turns/text");
  expect(await send().promise).toEqual(result);
  expect(urls.length).toBe(2);
});

test("audio is queued by playback time and can be cancelled", () => {
  const when: number[] = [];
  let stopped = 0;
  const context = {
    currentTime: 0,
    state: "running",
    createAnalyser: () => ({ connect() {}, disconnect() {} }),
    createBuffer: (_: number, size: number, rate: number) => ({
      getChannelData: () => new Float32Array(size),
      duration: size / rate,
    }),
    createBufferSource: () => ({
      connect() {},
      disconnect() {},
      start(t: number) {
        when.push(t);
      },
      stop() {
        stopped++;
      },
    }),
  };
  const player = new ReplyAudio(context as unknown as AudioContext);
  const packet = btoa("\x00".repeat(3840));
  player.push(packet);
  player.push(packet);
  expect(when[1] - when[0]).toBeCloseTo(0.08);
  player.close();
  expect(stopped).toBe(2);
});

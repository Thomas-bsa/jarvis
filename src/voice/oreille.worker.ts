import { InferenceSession, Tensor, env } from "onnxruntime-web/wasm";
import { BANDS, pictureOf, unit } from "@/core/voiceprint";

// Works beside the page, so that recognising a voice never makes the image or the sound
// stumble. It receives the engine and the model once, then speech.

export type Ask = { id: number } & ({ engine: ArrayBuffer; model: Uint8Array } | { pcm: Int16Array });
export type Told = { id: number; print?: number[] | null; error?: string };

const me = self as unknown as { postMessage(m: Told): void; onmessage: ((e: MessageEvent<Ask>) => void) | null };
let session: InferenceSession | null = null;

async function work(ask: Ask): Promise<Omit<Told, "id">> {
  if ("model" in ask) {
    env.wasm.numThreads = 1;
    env.wasm.wasmBinary = ask.engine;
    session = await InferenceSession.create(ask.model, { executionProviders: ["wasm"] });
    return {};
  }
  const picture = pictureOf(ask.pcm);
  if (!picture || !session) return { print: null };
  const out = await session.run({ [session.inputNames[0]]: new Tensor("float32", picture.data, [1, picture.frames, BANDS]) });
  return { print: unit(out[session.outputNames[0]].data as Float32Array) };
}

// One thing at a time: the engine does not like to be interrupted.
let queue = Promise.resolve();
me.onmessage = ({ data }) => {
  queue = queue.then(async () => {
    const told = await work(data).catch((e: Error) => ({ error: e.message }));
    me.postMessage({ id: data.id, ...told });
  });
};

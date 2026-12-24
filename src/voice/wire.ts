// The messages exchanged with Gemini during a live conversation. Shared by the
// device (the real thing) and the server (the self-test in the settings).

export interface ServerMessage {
  setupComplete?: object;
  serverContent?: {
    modelTurn?: { parts?: { text?: string; inlineData?: { mimeType?: string; data?: string } }[] };
    turnComplete?: boolean;
    generationComplete?: boolean;
    interrupted?: boolean;
    waitingForInput?: boolean;
    inputTranscription?: { text?: string };
    interimInputTranscription?: { text?: string };
    outputTranscription?: { text?: string };
    groundingMetadata?: { webSearchQueries?: string[]; groundingChunks?: { web?: { uri?: string; title?: string } }[] };
  };
  toolCall?: { functionCalls?: { id?: string; name?: string; args?: Record<string, unknown> }[] };
  toolCallCancellation?: { ids?: string[] };
  goAway?: { timeLeft?: string };
  sessionResumptionUpdate?: { newHandle?: string; resumable?: boolean };
  error?: { code?: number; message?: string };
}

export async function readMessage(data: unknown): Promise<ServerMessage> {
  const text = typeof data === "string" ? data : data instanceof ArrayBuffer ? new TextDecoder().decode(data) : await (data as Blob).text();
  return JSON.parse(text) as ServerMessage;
}

/** Written words. The 2.5 generation wants a complete turn; the later ones take words as they come. */
export const say = (text: string, model: string) =>
  /^gemini-2/.test(model) ? { clientContent: { turns: [{ role: "user", parts: [{ text }] }], turnComplete: true } } : { realtimeInput: { text } };
export const hear = (pcm: string) => ({ realtimeInput: { audio: { data: pcm, mimeType: "audio/pcm;rate=16000" } } });
export const see = (jpeg: string) => ({ realtimeInput: { video: { data: jpeg, mimeType: "image/jpeg" } } });
export const micClosed = { realtimeInput: { audioStreamEnd: true } };

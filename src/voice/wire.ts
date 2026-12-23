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

export const say = (text: string) => ({ realtimeInput: { text } });
export const hear = (pcm: string) => ({ realtimeInput: { audio: { data: pcm, mimeType: "audio/pcm;rate=16000" } } });
export const see = (jpeg: string) => ({ realtimeInput: { video: { data: jpeg, mimeType: "image/jpeg" } } });
export const micClosed = { realtimeInput: { audioStreamEnd: true } };

/** Why a line was cut, in words that help. */
export function closeReason(code: number, reason: string): string {
  if (/quota|exhausted|rate|limit/i.test(reason)) return "quota épuisé";
  if (/not found|not supported|unsupported|unavailable/i.test(reason)) return `modèle indisponible (${reason.slice(0, 120)})`;
  return reason ? reason.slice(0, 160) : `ligne coupée (${code})`;
}

// The Gemini Live messages, shared by the phone (real conversation) and the server (self-test).

export type LiveConfig = {
  token: string;
  models: string[];
  system: string;
  tools: unknown[];
  voice: string;
  ws: string;
};

export function setupMessage(c: LiveConfig, model: string, resumeHandle?: string) {
  return {
    setup: {
      model,
      generationConfig: {
        responseModalities: ["AUDIO"],
        speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: c.voice } } },
      },
      systemInstruction: { parts: [{ text: c.system }] },
      tools: c.tools,
      inputAudioTranscription: {},
      outputAudioTranscription: {},
      // Older parts of a long conversation are summarised away, so it is never cut after 15 minutes.
      contextWindowCompression: { slidingWindow: {} },
      // Lets the phone pick the conversation up again if the connection drops.
      sessionResumption: resumeHandle ? { handle: resumeHandle } : {},
    },
  };
}

/** A text turn (used to make Jarvis speak first). */
export function textTurn(text: string) {
  return { clientContent: { turns: [{ role: "user", parts: [{ text }] }], turnComplete: true } };
}

export type LiveServerMessage = {
  setupComplete?: object;
  serverContent?: {
    modelTurn?: { parts?: { inlineData?: { mimeType?: string; data?: string }; text?: string }[] };
    turnComplete?: boolean;
    generationComplete?: boolean;
    interrupted?: boolean;
    inputTranscription?: { text?: string };
    outputTranscription?: { text?: string };
  };
  toolCall?: { functionCalls?: { id: string; name: string; args?: Record<string, unknown> }[] };
  toolCallCancellation?: { ids?: string[] };
  goAway?: { timeLeft?: string };
  sessionResumptionUpdate?: { newHandle?: string; resumable?: boolean };
  error?: { message?: string };
};

export const liveUrl = (c: LiveConfig) => `${c.ws}?access_token=${encodeURIComponent(c.token)}`;

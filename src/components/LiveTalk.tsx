"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { Player, startMic, type Mic } from "@/lib/live-audio";
import { liveUrl, setupMessage, textTurn, type LiveConfig, type LiveServerMessage } from "@/lib/live-protocol";
import { Orb, type OrbState } from "./Orb";

type Msg = { role: "jarvis" | "user"; text: string };
type Mode = "bilan" | "libre";
type Phase = "connecting" | "live" | "ended" | "failed";

const OPENERS: Record<Mode, string> = {
  bilan: "[Le bilan de 23 h commence. Ouvre la conversation de vive voix.]",
  libre: "[Thomas vient d'ouvrir Jarvis. Salue-le brièvement, de façon naturelle, et demande ce que tu peux faire pour lui.]",
};

/**
 * Real-time voice conversation with Jarvis (Gemini Live): Thomas talks, Jarvis answers in under a second
 * with a natural voice, and stops as soon as Thomas cuts in. Jarvis's tools run on the server.
 */
export function LiveTalk({ mode, audio, onFallback }: { mode: Mode; audio: AudioContext; onFallback: (why: string) => void }) {
  const router = useRouter();
  const [phase, setPhase] = useState<Phase>("connecting");
  const [speaking, setSpeaking] = useState(false);
  const [hearing, setHearing] = useState(false);
  const [thinking, setThinking] = useState(false);
  const [muted, setMuted] = useState(false);
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [logged, setLogged] = useState<string[]>([]);
  const [notice, setNotice] = useState("");
  const [draft, setDraft] = useState("");

  const ctxRef = useRef<AudioContext | null>(null);
  const micRef = useRef<Mic | null>(null);
  const playerRef = useRef<Player | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const handleRef = useRef<string | undefined>(undefined);
  const modelRef = useRef<string | null>(null);
  const closingRef = useRef(false);
  const bedtimeRef = useRef(false);
  const retriesRef = useRef(0);
  const bottomRef = useRef<HTMLDivElement>(null);
  const connectRef = useRef<(modelIndex: number, resume: boolean) => Promise<void>>(async () => {});

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [msgs]);

  // Appends streamed transcription to the current message of that speaker, or starts a new one.
  const addText = useCallback((role: Msg["role"], text: string) => {
    if (!text) return;
    setMsgs((m) => {
      const last = m.at(-1);
      if (last?.role === role) return [...m.slice(0, -1), { role, text: last.text + text }];
      return [...m, { role, text: text.trimStart() }];
    });
  }, []);

  const shutdown = useCallback(() => {
    closingRef.current = true;
    wsRef.current?.close();
    wsRef.current = null;
    micRef.current?.stop();
    micRef.current = null;
    playerRef.current?.clear();
    void ctxRef.current?.close().catch(() => {});
    ctxRef.current = null;
  }, []);

  const send = useCallback((obj: unknown) => {
    const ws = wsRef.current;
    if (ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify(obj));
  }, []);

  const runTools = useCallback(async (calls: { id: string; name: string; args?: Record<string, unknown> }[]) => {
    setThinking(true);
    const functionResponses = await Promise.all(
      calls.map(async (c) => {
        let r = { ok: false, message: "erreur de connexion" };
        try {
          const res = await fetch("/api/jarvis/outil", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ name: c.name, args: c.args ?? {} }),
          });
          r = await res.json();
        } catch {}
        if (r.ok && r.message !== "déjà en mémoire") setLogged((l) => [...l, r.message]);
        if (c.name === "enregistrer_coucher") bedtimeRef.current = true;
        return { id: c.id, name: c.name, response: r };
      })
    );
    setThinking(false);
    send({ toolResponse: { functionResponses } });
    router.refresh();
  }, [router, send]);

  /** Opens (or re-opens) the connection. `modelIndex` moves down the list when a model is refused. */
  const connect = useCallback(
    async (modelIndex: number, resume: boolean) => {
      let config: LiveConfig;
      try {
        const res = await fetch("/api/jarvis/live", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ mode }),
        });
        if (res.status === 401) return router.push("/login");
        if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error ?? `erreur ${res.status}`);
        config = await res.json();
      } catch (e) {
        setPhase("failed");
        onFallback(`Le mode conversation n'a pas pu démarrer (${(e as Error).message}).`);
        return;
      }
      const model = resume && modelRef.current ? modelRef.current : config.models[modelIndex];
      if (!model) {
        setPhase("failed");
        onFallback("Aucun modèle vocal de Gemini n'a accepté la connexion.");
        return;
      }

      closingRef.current = false;
      let ready = false;
      let replaced = false; // this socket is being swapped for a fresh one
      const ws = new WebSocket(liveUrl(config));
      wsRef.current = ws;

      ws.onopen = () => ws.send(JSON.stringify(setupMessage(config, model, resume ? handleRef.current : undefined)));

      ws.onmessage = async (ev) => {
        const raw = typeof ev.data === "string" ? ev.data : await (ev.data as Blob).text();
        let m: LiveServerMessage;
        try {
          m = JSON.parse(raw);
        } catch {
          return;
        }
        if (m.setupComplete) {
          ready = true;
          modelRef.current = model;
          retriesRef.current = 0;
          setPhase("live");
          setNotice("");
          if (!resume) send(textTurn(OPENERS[mode]));
        }
        const sc = m.serverContent;
        if (sc) {
          if (sc.interrupted) playerRef.current?.clear();
          for (const p of sc.modelTurn?.parts ?? []) {
            if (p.inlineData?.data && p.inlineData.mimeType?.startsWith("audio/")) {
              const rate = Number(p.inlineData.mimeType.match(/rate=(\d+)/)?.[1] ?? 24000);
              playerRef.current?.play(p.inlineData.data, rate);
              setThinking(false);
            }
          }
          if (sc.inputTranscription?.text) {
            addText("user", sc.inputTranscription.text);
            setThinking(true);
          }
          if (sc.outputTranscription?.text) addText("jarvis", sc.outputTranscription.text);
          if (sc.turnComplete) {
            setThinking(false);
            if (bedtimeRef.current) {
              // Let the goodnight finish, then hang up.
              const wait = () => (playerRef.current?.playing ? setTimeout(wait, 300) : (shutdown(), setPhase("ended")));
              setTimeout(wait, 500);
            }
          }
        }
        if (m.toolCall?.functionCalls?.length) void runTools(m.toolCall.functionCalls);
        if (m.sessionResumptionUpdate?.resumable && m.sessionResumptionUpdate.newHandle) handleRef.current = m.sessionResumptionUpdate.newHandle;
        if (m.goAway) {
          // Google closes long connections: reconnect quietly and carry on.
          replaced = true;
          ws.close();
          void connectRef.current(modelIndex, true);
        }
      };

      ws.onclose = (e) => {
        if (wsRef.current === ws) wsRef.current = null;
        if (closingRef.current || replaced) return;
        if (!ready && !resume) {
          // This model was refused (renamed, or not in the free tier): try the next one.
          console.warn("Live refusé", model, e.code, e.reason);
          if (modelIndex + 1 < Math.min(config.models.length, 4)) return void connectRef.current(modelIndex + 1, false);
          setPhase("failed");
          onFallback(`Gemini a refusé la conversation vocale (${e.code} ${e.reason || "sans raison"}).`);
          return;
        }
        if (retriesRef.current++ < 3) {
          setNotice("Connexion interrompue, je me reconnecte…");
          void connectRef.current(modelIndex, true);
        } else {
          setPhase("failed");
          onFallback(`La connexion avec Gemini est coupée (${e.code} ${e.reason || ""}).`);
        }
      };
    },
    [addText, mode, onFallback, router, runTools, send, shutdown]
  );
  useEffect(() => {
    connectRef.current = connect;
  }, [connect]);

  // Start. The audio context was created and unlocked by Thomas's tap (required on iPhone).
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const ctx = audio;
      ctxRef.current = ctx;
      void ctx.resume();
      // iPhone: keep speaker output loud while the mic is on.
      const nav = navigator as Navigator & { audioSession?: { type: string } };
      if (nav.audioSession) nav.audioSession.type = "play-and-record";
      playerRef.current = new Player(ctx, setSpeaking);
      try {
        micRef.current = await startMic(
          ctx,
          (b64) => send({ realtimeInput: { audio: { data: b64, mimeType: "audio/pcm;rate=16000" } } }),
          (v) => setHearing(v > 0.12)
        );
      } catch {
        if (!cancelled) onFallback("Micro refusé. Autorisez-le : Réglages de l'iPhone › Safari › Microphone › Autoriser.");
        return;
      }
      if (!cancelled) void connectRef.current(0, false);
    })();
    return () => {
      cancelled = true;
      shutdown();
    };
    // Runs once per conversation.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const toggleMute = () => {
    const m = !muted;
    setMuted(m);
    micRef.current?.setMuted(m);
  };

  const typeIt = (e: React.FormEvent) => {
    e.preventDefault();
    const t = draft.trim();
    if (!t) return;
    setDraft("");
    playerRef.current?.clear();
    setMsgs((m) => [...m, { role: "user", text: t }]);
    setThinking(true);
    send(textTurn(t));
  };

  const state: OrbState = speaking ? "speaking" : thinking || phase === "connecting" ? "thinking" : hearing && !muted ? "listening" : "idle";
  const status =
    phase === "connecting"
      ? "Connexion"
      : phase === "ended"
        ? mode === "bilan"
          ? "Bilan enregistré"
          : "Conversation terminée"
        : speaking
          ? "Jarvis parle"
          : thinking
            ? "Réflexion"
            : muted
              ? "Micro coupé"
              : "Je vous écoute";

  return (
    <div className="flex min-h-[calc(100dvh-140px)] flex-col gap-4">
      <header className="flex min-h-11 items-center justify-between pt-4">
        <div className="label text-cyan">{mode === "bilan" ? "Bilan du soir" : "Conversation"} · en direct</div>
        {phase === "live" && (
          <button onClick={toggleMute} className="flex min-h-11 items-center gap-2 text-sm text-muted hover:text-ink-2" aria-pressed={muted}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden="true">
              <rect x="9" y="3" width="6" height="12" rx="3" />
              <path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
              {muted && <path d="M4 4l16 16" />}
            </svg>
            {muted ? "Micro coupé" : "Micro ouvert"}
          </button>
        )}
      </header>

      <div className="flex flex-col items-center gap-2">
        <Orb state={state} />
        <div className="label text-muted" aria-live="polite">
          {status}
        </div>
        {phase === "live" && msgs.length < 2 && (
          <p className="text-center text-[13px] text-muted">Parlez normalement, Monsieur. Vous pouvez me couper la parole à tout moment.</p>
        )}
      </div>

      {logged.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {logged.map((l, i) => (
            <span key={i} className="fade-up rounded-full border border-mint/30 bg-mint/10 px-3 py-1 text-xs text-mint">
              ✓ {l}
            </span>
          ))}
        </div>
      )}

      <div className="flex flex-1 flex-col justify-end gap-3" aria-live="polite">
        {msgs.map((m, i) =>
          m.role === "jarvis" ? (
            <div key={i} className="fade-up max-w-[92%] self-start">
              <div className="label mb-1 text-[10.5px] text-cyan">Jarvis</div>
              <div className="text-[15px] leading-relaxed">{m.text}</div>
            </div>
          ) : (
            <div key={i} className="fade-up max-w-[80%] self-end text-right">
              <div className="label mb-1 text-[10.5px] text-muted">Vous</div>
              <div className="inline-block rounded-2xl rounded-br-sm border border-white/10 bg-[#121C27] px-3 py-2.5 text-left text-sm">{m.text}</div>
            </div>
          )
        )}
        <div ref={bottomRef} />
      </div>

      {notice && <p className="fade-up text-center text-[13px] text-amber" role="status">{notice}</p>}

      {phase === "ended" ? (
        <Link href="/" className="btn btn-primary w-full">
          Retour à l&apos;accueil
        </Link>
      ) : (
        <div className="flex flex-col gap-3">
          <form className="flex w-full gap-2" onSubmit={typeIt}>
            <label className="sr-only" htmlFor="jv-live-input">Écrire à Jarvis</label>
            <input id="jv-live-input" value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="…ou écrivez ici" className="field" autoComplete="off" />
            <button className="btn btn-ghost" disabled={!draft.trim() || phase !== "live"}>
              Envoyer
            </button>
          </form>
          <button
            className="btn btn-ghost min-h-12 w-full border-[#FF7A7A]/40 text-[#FF9A9A]"
            onClick={() => {
              shutdown();
              setPhase("ended");
            }}
          >
            Terminer la conversation
          </button>
        </div>
      )}
    </div>
  );
}

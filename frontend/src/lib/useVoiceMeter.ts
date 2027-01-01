import { useCallback, useEffect, useRef } from "react";

// Keep audio samples in the browser. The waveform reads the current analyser
// directly, so sound levels never cause the transcript to re-render.
export function useVoiceMeter() {
  const context = useRef<AudioContext | null>(null);
  const analyser = useRef<AnalyserNode | null>(null);
  const source = useRef<AudioNode | null>(null);

  const disconnect = useCallback(() => {
    source.current?.disconnect();
    source.current = null;
    analyser.current = null;
  }, []);

  // Browsers require an audio context to start during a user gesture.
  const enable = useCallback((forPlayback = false) => {
    if (
      (!forPlayback && window.matchMedia("(prefers-reduced-motion: reduce)").matches) ||
      !window.AudioContext
    )
      return;
    try {
      context.current ??= new AudioContext();
      if (context.current.state === "suspended") void context.current.resume().catch(() => {});
    } catch {
      // The recorder and normal HTML audio playback can work without metering.
    }
  }, []);

  const measure = useCallback(
    (input: MediaStream | HTMLAudioElement) => {
      disconnect();
      const ctx = context.current;
      if (!ctx || ctx.state !== "running") return;
      try {
        const meter = ctx.createAnalyser();
        meter.fftSize = 512;
        if (input instanceof HTMLAudioElement) {
          const player = ctx.createMediaElementSource(input);
          player.connect(ctx.destination);
          source.current = player;
        } else {
          source.current = ctx.createMediaStreamSource(input);
        }
        source.current.connect(meter);
        analyser.current = meter;
      } catch {
        analyser.current = null;
      }
    },
    [disconnect],
  );

  useEffect(
    () => () => {
      disconnect();
      void context.current?.close().catch(() => {});
      context.current = null;
    },
    [disconnect],
  );

  return { enable, measure, disconnect, analyser, context };
}

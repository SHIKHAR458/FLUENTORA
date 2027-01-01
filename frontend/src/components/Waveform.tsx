import { useEffect, useRef, type RefObject } from "react";

type Props = {
  mode?: "idle" | "recording" | "speaking" | "thinking" | "starting" | "failed";
  analyser?: RefObject<AnalyserNode | null>;
};

export function Waveform({ mode, analyser }: Props) {
  const bars = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const element = bars.current;
    if (!element || !analyser || (mode !== "recording" && mode !== "speaking")) return;

    const columns = Array.from(element.querySelectorAll("span"));
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const samples = new Uint8Array(512);
    let frame = 0;
    let last = 0;
    function draw(now: number) {
      frame = requestAnimationFrame(draw);
      const meter = analyser?.current;
      if (!meter || now - last < 40) return;
      last = now;
      meter.getByteTimeDomainData(samples);
      // Show the amplitude of five consecutive slices of the current audio buffer.
      const size = Math.floor(samples.length / columns.length);
      for (const [i, column] of columns.entries()) {
        let energy = 0;
        for (const sample of samples.subarray(i * size, (i + 1) * size)) {
          energy += ((sample - 128) / 128) ** 2;
        }
        const level = Math.min(1, Math.sqrt(energy / size) * 6);
        column.style.setProperty("--level", String(level));
      }
    }
    function reset() {
      cancelAnimationFrame(frame);
      for (const bar of columns) bar.style.removeProperty("--level");
    }
    function resume() {
      reset();
      if (!motion.matches) frame = requestAnimationFrame(draw);
    }
    resume();
    motion.addEventListener("change", resume);
    return () => {
      motion.removeEventListener("change", resume);
      reset();
    };
  }, [mode, analyser]);

  return (
    <div className="waveform" data-mode={mode} aria-hidden="true" ref={bars}>
      <span />
      <span />
      <span />
      <span />
      <span />
    </div>
  );
}

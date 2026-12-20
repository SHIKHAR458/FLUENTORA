import { useEffect, useRef, type RefObject } from "react";

type Props = {
  landscape?: boolean;
  mode?: "idle" | "recording" | "speaking" | "thinking" | "starting" | "failed";
  analyser?: RefObject<AnalyserNode | null>;
};

const tau = Math.PI * 2;

// A field of fine threads passes behind the orb. Rasterize it only on resize,
// then let the compositor handle the slow drift independent of the voice.
function drawSky(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  const dpi = Math.min(2, window.devicePixelRatio);
  canvas.width = Math.round(w * dpi);
  canvas.height = Math.round(h * dpi);
  ctx.scale(dpi, dpi);
  let seed = 212;
  function random() {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  }
  for (let i = 0; i < w * 0.48; i++) {
    const x = random() * w,
      y = random() * h;
    ctx.fillStyle = "rgba(185,197,255," + (0.12 + random() * 0.65) + ")";
    ctx.beginPath();
    ctx.arc(x, y, random() ** 4 * 1.15 + 0.35, 0, tau);
    ctx.fill();
  }
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.translate(w / 2, h / 2);
    ctx.scale(side, 1);
    const width = w / 2;
    const gradient = ctx.createLinearGradient(0, 0, width, 0);
    const left = side < 0;
    gradient.addColorStop(0, left ? "#825cff" : "#578cff");
    gradient.addColorStop(0.39, left ? "#7072ff" : "#4ddffc");
    gradient.addColorStop(0.72, left ? "#af63ff" : "#6260ff");
    gradient.addColorStop(1, left ? "#622bf7" : "#bb5dff");
    ctx.strokeStyle = gradient;
    ctx.fillStyle = gradient;
    const a = Math.min(1, w / 950) * h;
    for (let j = 0; j < 66; j++) {
      const f = j / 65;
      ctx.beginPath();
      for (let x = 0; x <= width; x += 3) {
        const u = x / width;
        const y =
          a *
          (0.07 +
            0.12 * Math.sin(7.6 * u + f * 2.75 + side * 0.65) +
            0.045 * Math.sin(12 * u - f * 2.2) +
            (f - 0.5) * 0.17);
        ctx.lineTo(x, y);
        if (random() < 0.018) {
          ctx.globalAlpha = 0.28 + random() * 0.5;
          ctx.fillRect(x, y + (random() - 0.5) * 38, 1.35, 1.35);
        }
      }
      ctx.globalAlpha = 0.06 + 0.32 * (1 - f) ** 4 + 0.12 * f ** 3;
      ctx.lineWidth = 0.75;
      ctx.stroke();
    }
    ctx.restore();
  }
}

function drawOrb(ctx: CanvasRenderingContext2D, t: number, level: number) {
  // Work in a 300-unit coordinate system regardless of the on-screen size.
  const size = ctx.canvas.width;
  ctx.setTransform(size / 300, 0, 0, size / 300, size / 2, size / 2);
  ctx.clearRect(-150, -150, 300, 300);
  ctx.save();
  ctx.beginPath();
  ctx.arc(0, 0, 150, 0, tau);
  ctx.clip();
  ctx.globalCompositeOperation = "lighter";
  const gradient = ctx.createLinearGradient(-145, -35, 135, 58);
  for (const [offset, color] of [
    [0, "#ee94ff"],
    [0.27, "#9954ff"],
    [0.56, "#6366ff"],
    [0.8, "#37bcff"],
    [1, "#80fff7"],
  ] as const)
    gradient.addColorStop(offset, color);
  ctx.strokeStyle = gradient;
  const breath = Math.sin(t * 0.8);
  // Progressively offset closed contour lines to form a translucent shell.
  for (let i = 0; i < 54; i++) {
    const f = i / 53;
    ctx.beginPath();
    for (let j = 0; j <= 128; j++) {
      const theta = (j * tau) / 128;
      const radius =
        148 -
        (9 + 8 * Math.sin(3 * theta + t) + 4 * Math.cos(theta * 5 - t)) * f -
        f * f * (18 + 12 * Math.sin(theta * 2 - 0.45 * t) + 8 * level);
      ctx.lineTo(radius * Math.cos(theta), radius * Math.sin(theta));
    }
    ctx.closePath();
    ctx.globalAlpha = 0.052 + 0.18 * (1 - f) ** 5;
    ctx.lineWidth = 0.68;
    ctx.stroke();
  }
  // Sweep curved ribbons across the front and back of the sphere.
  for (let layer = 0; layer < 3; layer++) {
    const phase = t * 0.85 + layer * 2.08;
    for (let j = 0; j < 52; j++) {
      const f = j / 51;
      const bend = Math.sin(phase + f * 1.55);
      const amplitude = (38 + level * 26) * bend;
      const mid = (layer - 1) * 42 + (f - 0.5) * 68 + 14 * breath;
      ctx.beginPath();
      ctx.moveTo(-155, 18 + layer * 8 + 12 * Math.cos(phase));
      ctx.bezierCurveTo(
        -86,
        mid - 80 + amplitude * 2.3,
        -46,
        mid - amplitude,
        0,
        mid + amplitude * 0.45,
      );
      ctx.bezierCurveTo(
        57,
        mid + amplitude * 1.9,
        103,
        mid + 45 - amplitude * 2,
        155,
        -32 + layer * 8 + 10 * bend,
      );
      ctx.globalAlpha = 0.075 + 0.26 * (1 - f) ** 6 + 0.12 * f ** 5;
      ctx.lineWidth = 0.8;
      ctx.stroke();
      if (j === 0 || j === 51) {
        ctx.lineWidth = 9;
        ctx.globalAlpha = 0.07;
        ctx.stroke();
      }
    }
  }
  ctx.restore();
}

export function VoiceOrb({ landscape = false, mode = "idle", analyser }: Props) {
  const sky = useRef<HTMLCanvasElement>(null);
  const orb = useRef<HTMLCanvasElement>(null);
  const shell = useRef<HTMLDivElement>(null);
  const state = useRef(mode);
  useEffect(() => {
    state.current = mode;
  }, [mode]);

  useEffect(() => {
    const canvas = orb.current;
    const ctx = canvas?.getContext("2d");
    if (!ctx || !canvas) return;
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const samples = new Uint8Array(512);
    let frame = 0,
      last = 0,
      time = 1.2,
      level = 0,
      visible = true;
    function render(now: number) {
      if (!ctx || !canvas) return;
      if (!motion.matches && visible) frame = requestAnimationFrame(render);
      if (last && now - last < 32 && !motion.matches) return;
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const meter = analyser?.current;
      let target = 0;
      if (meter && !motion.matches) {
        meter.getByteTimeDomainData(samples);
        let energy = 0;
        for (const value of samples) energy += ((value - 128) / 128) ** 2;
        target = Math.min(1, Math.sqrt(energy / samples.length) * 6);
      }
      level += (target - level) * (target > level ? 0.55 : 0.16);
      time += dt * (state.current === "thinking" ? 2.1 : 0.65 + level * 1.9);
      if (analyser) shell.current?.style.setProperty("--voice-scale", String(1 + level * 0.12));
      drawOrb(ctx, time, level);
    }
    function resume() {
      cancelAnimationFrame(frame);
      last = 0;
      if (visible) render(performance.now());
    }
    const observer = new IntersectionObserver((entries) => {
      visible = !!entries[0]?.isIntersecting;
      resume();
    });
    observer.observe(canvas);
    const resize = new ResizeObserver(() => {
      if (sky.current) drawSky(sky.current);
      canvas.width = canvas.height = Math.min(
        680,
        Math.max(
          100,
          Math.round(canvas.clientWidth * Math.min(2.5, window.devicePixelRatio * 1.5)),
        ),
      );
      resume();
    });
    resize.observe(canvas);
    if (sky.current) resize.observe(sky.current);
    motion.addEventListener("change", resume);
    return () => {
      resize.disconnect();
      observer.disconnect();
      motion.removeEventListener("change", resume);
      cancelAnimationFrame(frame);
    };
  }, [analyser]);

  return (
    <div className={landscape ? "orb-stage" : "orb-inline"} data-mode={mode} aria-hidden="true">
      {landscape && <canvas ref={sky} className="aurora-sky" />}
      <div ref={shell} className="orb-shell">
        <div className="orb-core">
          <canvas ref={orb} />
        </div>
      </div>
    </div>
  );
}

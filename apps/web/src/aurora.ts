export function createAurora(canvas: HTMLCanvasElement) {
  const sky = canvas.getContext('2d');
  const layer = document.createElement('canvas');
  const light = layer.getContext('2d');
  const bloom = document.createElement('canvas');
  const glow = bloom.getContext('2d');
  if (!sky || !light || !glow) return () => {};
  const colors = getComputedStyle(canvas).getPropertyValue('--spectrum').trim().split(/,\s*/);
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const stars = Array.from(
    { length: 460 },
    () => [Math.random(), Math.random(), Math.random()] as const,
  );
  let visible = true;
  let frame = 0;
  let previous = 0;
  let time = 0;

  // Each ray peaks near the lower edge and trails off into the sky.
  const ray = light.createLinearGradient(0, 0, 0, 1);
  ray.addColorStop(0, 'transparent');
  ray.addColorStop(0.58, '#ffffff48');
  ray.addColorStop(0.83, '#ffffffb0');
  ray.addColorStop(0.91, 'white');
  ray.addColorStop(0.95, '#ffffff50');
  ray.addColorStop(1, 'transparent');

  const draw = () => {
    const { width: w, height: h } = canvas;
    sky.clearRect(0, 0, w, h);
    sky.fillStyle = 'white';
    for (const [x, y, size] of stars) {
      sky.globalAlpha = size * 0.65;
      sky.fillRect(x * w, y * h, size * 1.6, size * 1.6);
    }
    const { sin, cos } = Math;
    for (let band = 0; band < 2; band++) {
      light.clearRect(0, 0, w, h);
      light.globalCompositeOperation = 'lighter';
      light.fillStyle = ray;
      const t = time * 0.32 + band * 4;
      // Project a folded sheet. Overlapping rays brighten tight bends.
      for (let i = -0.2 * w; i < 1.2 * w; i += 1) {
        const u = i / w;
        const phase = 14 * u + t + 1.6 * sin(7 * u - t * 0.6);
        const x = u + 0.056 * sin(phase) + 0.011 * sin(phase * 2.7 + t);
        const y =
          0.23 +
          band * 0.15 +
          0.102 * cos(6 * u - t * 0.58) +
          0.06 * cos(phase) +
          0.015 * cos(phase * 2.7 + t);
        const length = h * (0.38 + 0.09 * sin(phase + t) + 0.026 * cos(i * 0.21 + t));
        const shimmer =
          0.68 + 0.14 * sin(i * 0.37 + t) + 0.11 * sin(i * 0.097 - t) + 0.07 * cos(i * 1.6);
        light.globalAlpha = shimmer * (0.66 + 0.22 * sin(phase - t * 0.4));
        const lean = 0.14 * sin(3 * u + t * 0.52);
        light.setTransform(
          1,
          0,
          lean * length,
          length,
          x * w - lean * length * 0.91,
          y * h - length * 0.91,
        );
        light.fillRect(0, 0, 2, 1);
      }
      light.resetTransform();
      light.globalAlpha = 1;
      light.globalCompositeOperation = 'source-in';
      const shift = time * 0.23 + band * 1.4 + 2;
      const step = w / colors.length;
      const start = -step * (shift % 1);
      const spectrum = light.createLinearGradient(start, 0, start + w + step, 0);
      for (let i = 0; i <= colors.length + 1; i++) {
        const offset = i / (colors.length + 1);
        spectrum.addColorStop(offset, colors[(i + Math.floor(shift)) % colors.length]!);
      }
      light.fillStyle = spectrum;
      light.fillRect(0, 0, w, h);
      sky.globalCompositeOperation = 'lighter';
      sky.globalAlpha = 0.34;
      sky.drawImage(layer, 0, 0);
      // Diffuse the narrow rays at two scales, retaining fine detail at the rim.
      for (const scale of [5, 28]) {
        const bw = Math.ceil(w / scale);
        const bh = Math.ceil(h / scale);
        glow.clearRect(0, 0, bloom.width, bloom.height);
        glow.drawImage(layer, 0, 0, bw, bh);
        sky.globalAlpha = scale === 5 ? 0.32 : 0.4;
        sky.drawImage(bloom, 0, 0, bw, bh, 0, 0, w, h);
      }
    }
    sky.globalCompositeOperation = 'source-over';
    sky.globalAlpha = 1;
    sky.save();
    sky.scale(w, h);
    const shade = sky.createRadialGradient(0.5, 0.34, 0, 0.5, 0.34, w < 600 ? 0.56 : 0.42);
    shade.addColorStop(0, '#070c20d9');
    shade.addColorStop(0.45, '#070c2099');
    shade.addColorStop(1, '#070c2000');
    sky.fillStyle = shade;
    sky.fillRect(0, 0, 1, 1);
    sky.restore();
  };
  const animate = (now: number) => {
    if (now - previous >= 1000 / 30) {
      time += Math.min(now - previous, 100) / 1000;
      previous = now;
      draw();
    }
    frame = requestAnimationFrame(animate);
  };
  const sync = () => {
    cancelAnimationFrame(frame);
    if (!visible || document.hidden) return;
    const scale = Math.min(1, 1440 / innerWidth, 1000 / innerHeight);
    canvas.width = layer.width = Math.round(innerWidth * scale);
    canvas.height = layer.height = Math.round(innerHeight * scale);
    bloom.width = Math.ceil(canvas.width / 5);
    bloom.height = Math.ceil(canvas.height / 5);
    glow.imageSmoothingQuality = 'high';
    draw();
    if (!reduced.matches) frame = requestAnimationFrame(animate);
  };
  reduced.addEventListener('change', sync);
  document.addEventListener('visibilitychange', sync);
  window.addEventListener('resize', sync);
  sync();
  return (show: boolean) => {
    visible = show;
    sync();
  };
}

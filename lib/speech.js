// Browser speech helpers (Web Speech API + a short ambient-noise reading).
// Production would stream noise-suppressed audio to an Indic ASR service
// (e.g. Bhashini / IndicConformer) behind the same /api/turn contract.

export const getRecognizer = () =>
  typeof window === "undefined" ? null : window.SpeechRecognition || window.webkitSpeechRecognition || null;

export function voiceFor(languages, lang) {
  if (typeof window === "undefined" || !("speechSynthesis" in window) || !languages?.[lang]) return null;
  const tag = languages[lang].speech.toLowerCase();
  const voices = window.speechSynthesis.getVoices();
  return voices.find((v) => v.lang.toLowerCase() === tag)
    || voices.find((v) => v.lang.toLowerCase().replace("_", "-").startsWith(`${lang}-`))
    || voices.find((v) => v.lang.toLowerCase() === lang) || null;
}

/**
 * ~300 ms ambient reading with the browser's noise suppression on, returned in dBFS.
 * Runs before recognition starts so the two never compete for the microphone.
 */
export async function measureNoise(onLevel) {
  if (!navigator.mediaDevices?.getUserMedia) return null;
  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: { noiseSuppression: true, echoCancellation: true, autoGainControl: true },
    });
    const ctx = new AudioContext();
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 2048;
    ctx.createMediaStreamSource(stream).connect(analyser);
    const buf = new Float32Array(analyser.fftSize);
    let sum = 0;
    let n = 0;
    const t0 = performance.now();
    await new Promise((resolve) => {
      const tick = () => {
        analyser.getFloatTimeDomainData(buf);
        let s = 0;
        for (const x of buf) s += x * x;
        const rms = Math.sqrt(s / buf.length);
        sum += rms;
        n++;
        onLevel?.(1 + Math.min(0.25, rms * 4));
        if (performance.now() - t0 > 300) resolve();
        else requestAnimationFrame(tick);
      };
      tick();
    });
    stream.getTracks().forEach((t) => t.stop());
    ctx.close();
    return Math.round(20 * Math.log10(Math.max(1e-6, sum / n)));
  } catch {
    return null;
  }
}

// Laptop webcam QR scanner: the browser's BarcodeDetector where available
// (Chrome on Mac, ChromeOS, Android), otherwise jsQR on canvas frames.
import React, { useEffect, useRef, useState } from "react";
import jsQR from "jsqr";
import { Banner } from "./kit";

export function QrScanner({ onCode, height = 320 }: { onCode: (text: string) => void; height?: number }) {
  const video = useRef<HTMLVideoElement | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const cb = useRef(onCode); cb.current = onCode;

  useEffect(() => {
    let stream: MediaStream | null = null, raf = 0, alive = true;
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    const Detector = (window as any).BarcodeDetector;
    const detector = Detector ? new Detector({ formats: ["qr_code"] }) : null;
    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment", width: { ideal: 1280 }, height: { ideal: 720 } } });
        if (!alive || !video.current) return;
        video.current.srcObject = stream;
        await video.current.play();
        const tick = async () => {
          if (!alive || !video.current) return;
          const v = video.current;
          if (v.readyState >= 2) {
            try {
              if (detector) {
                for (const c of await detector.detect(v)) cb.current(c.rawValue);
              } else if (ctx) {
                // Scan a scaled-down frame (fast), then the centre square at full detail
                // (catches a phone propped further from the camera).
                const scale = Math.min(1, 800 / v.videoWidth);
                canvas.width = Math.round(v.videoWidth * scale); canvas.height = Math.round(v.videoHeight * scale);
                ctx.drawImage(v, 0, 0, canvas.width, canvas.height);
                let img = ctx.getImageData(0, 0, canvas.width, canvas.height);
                let code = jsQR(img.data, img.width, img.height, { inversionAttempts: "dontInvert" });
                if (!code) {
                  const side = Math.min(v.videoWidth, v.videoHeight) * 0.6;
                  canvas.width = canvas.height = Math.round(Math.min(side, 600));
                  ctx.drawImage(v, (v.videoWidth - side) / 2, (v.videoHeight - side) / 2, side, side, 0, 0, canvas.width, canvas.height);
                  img = ctx.getImageData(0, 0, canvas.width, canvas.height);
                  code = jsQR(img.data, img.width, img.height, { inversionAttempts: "dontInvert" });
                }
                if (code?.data) cb.current(code.data);
              }
            } catch { /* keep scanning */ }
          }
          raf = requestAnimationFrame(tick);
        };
        tick();
      } catch {
        setErr("Couldn't open the camera. Allow camera access for this site in the browser, then try again.");
      }
    })();
    return () => { alive = false; cancelAnimationFrame(raf); stream?.getTracks().forEach((t) => t.stop()); };
  }, []);

  if (err) return <Banner tone="bad" text={err} />;
  return (
    <div style={{ height, borderRadius: 16, overflow: "hidden", background: "#000" }}>
      <video ref={video} muted playsInline style={{ width: "100%", height: "100%", objectFit: "cover", transform: "scaleX(-1)" }} />
    </div>
  );
}

"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import jsQR from "jsqr";
import { Camera, X } from "lucide-react";

export function decodeHandoffPixels(
  data: Uint8ClampedArray,
  width: number,
  height: number,
): string | null {
  const decoded = jsQR(data, width, height, {
    inversionAttempts: "attemptBoth",
  })
    ?.data?.trim()
    .toUpperCase();
  return decoded && /^[A-F0-9]{12}$/.test(decoded) ? decoded : null;
}

export function HandoffScanner({ onCode }: { onCode: (code: string) => void }) {
  const [camera, setCamera] = useState(false),
    [error, setError] = useState(""),
    [status, setStatus] = useState("");
  const video = useRef<HTMLVideoElement>(null);
  const scan = useCallback(
    (value: string) => {
      onCode(value);
      setCamera(false);
      setError("");
      setStatus("QR read. Confirm the handoff below.");
    },
    [onCode],
  );
  useEffect(() => {
    if (!camera) return;
    let closed = false,
      stream: MediaStream | undefined,
      frame = 0,
      last = 0;
    const canvas = document.createElement("canvas"),
      ctx = canvas.getContext("2d", { willReadFrequently: true });
    const tick = (time: number) => {
      if (closed) return;
      const v = video.current;
      if (v && ctx && v.readyState >= 2 && v.videoWidth && time - last > 160) {
        last = time;
        const scale = Math.min(1, 720 / Math.max(v.videoWidth, v.videoHeight));
        canvas.width = Math.round(v.videoWidth * scale);
        canvas.height = Math.round(v.videoHeight * scale);
        ctx.drawImage(v, 0, 0, canvas.width, canvas.height);
        const data = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const value = decodeHandoffPixels(data.data, data.width, data.height);
        if (value) {
          scan(value);
          return;
        }
      }
      frame = requestAnimationFrame(tick);
    };
    async function init() {
      try {
        if (!navigator.mediaDevices?.getUserMedia)
          throw new Error(
            "Camera unavailable. Use a QR image or enter the code.",
          );
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: "environment" } },
          audio: false,
        });
        if (closed) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        const v = video.current;
        if (!v) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        v.srcObject = stream;
        await v.play();
        if (!closed) {
          setStatus("Point your camera at the volunteer's QR.");
          frame = requestAnimationFrame(tick);
        }
      } catch {
        if (!closed) {
          setError(
            "Camera unavailable or permission denied. Choose a QR image or enter the code.",
          );
          setCamera(false);
        }
      }
    }
    void init();
    return () => {
      closed = true;
      cancelAnimationFrame(frame);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [camera, scan]);
  const readImage = async (file: File | undefined) => {
    if (!file) return;
    setError("");
    setStatus("");
    if (!file.type.startsWith("image/") || file.size > 5 * 1024 * 1024) {
      setError("Choose a QR image smaller than 5 MB.");
      return;
    }
    let bitmap: ImageBitmap | undefined;
    try {
      bitmap = await createImageBitmap(file);
      const scale = Math.min(1, 1200 / Math.max(bitmap.width, bitmap.height));
      const c = document.createElement("canvas");
      c.width = Math.max(1, Math.round(bitmap.width * scale));
      c.height = Math.max(1, Math.round(bitmap.height * scale));
      const ctx = c.getContext("2d");
      if (!ctx) throw new Error("No canvas");
      ctx.drawImage(bitmap, 0, 0, c.width, c.height);
      const d = ctx.getImageData(0, 0, c.width, c.height);
      const value = decodeHandoffPixels(d.data, d.width, d.height);
      if (!value) {
        setError("No valid handoff QR found. Try again or type the code.");
        return;
      }
      scan(value);
    } catch {
      setError("Could not read the QR image. Try again or enter the code.");
    } finally {
      bitmap?.close();
    }
  };
  return (
    <div className="form-stack qr-scanner">
      <div className="form-actions">
        <button
          className="btn outline"
          type="button"
          onClick={() => {
            setError("");
            setStatus("");
            setCamera((v) => !v);
          }}
        >
          {camera ? (
            <>
              <X size={16} /> Close camera
            </>
          ) : (
            <>
              <Camera size={16} /> Scan QR code
            </>
          )}
        </button>
        <label className="field">
          <span>Or select a QR image</span>
          <input
            type="file"
            accept="image/*"
            aria-label="Select QR image"
            onChange={(e) => {
              const file = e.currentTarget.files?.[0];
              e.currentTarget.value = "";
              void readImage(file);
            }}
          />
        </label>
      </div>
      {camera && (
        <video
          ref={video}
          muted
          playsInline
          autoPlay
          aria-label="QR scanner camera"
          style={{ width: "100%", maxWidth: 360, borderRadius: 12 }}
        />
      )}
      {status && (
        <p role="status" className="small muted">
          {status}
        </p>
      )}
      {error && (
        <p role="alert" className="small">
          {error}
        </p>
      )}
      <p className="small muted">
        Camera and image decoding happen on this device. Nothing is uploaded.
      </p>
    </div>
  );
}

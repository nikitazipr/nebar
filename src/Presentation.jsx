import React, { useEffect, useRef, useState } from "react";
import { Pause, Play, RotateCcw } from "lucide-react";
import { Model, imagePath } from "./ui";
import { Photo } from "./photos";
import { look } from "./style";

function Orbit({ src, name }) {
  const clip = useRef(null),
    canvas = useRef(null),
    drag = useRef(null);
  const [error, fail] = useState(false),
    [playing, setPlaying] = useState(false);
  const local = src === "highball";
  function show() {
    const v = clip.current;
    if (!local || !v || v.readyState < 2 || !canvas.current) return;
    const c = canvas.current.getContext("2d", { willReadFrequently: true });
    c.drawImage(v, 0, 0, 360, 480);
    const frame = c.getImageData(0, 0, 360, 480),
      p = frame.data;
    for (let i = 0; i < p.length; i += 4) {
      const max = Math.max(p[i], p[i + 1]),
        blue = p[i + 2] - max;
      if (blue > 20) {
        p[i + 3] = 255 - Math.min(255, (blue - 20) * 1.55);
        p[i + 2] = max + 14;
      }
    }
    c.putImageData(frame, 0, 0);
  }
  useEffect(() => {
    const v = clip.current;
    let tick;
    const next = () => {
      show();
      if (v.requestVideoFrameCallback) tick = v.requestVideoFrameCallback(next);
      else if (!v.paused) tick = requestAnimationFrame(next);
    };
    if (local && v.requestVideoFrameCallback)
      tick = v.requestVideoFrameCallback(next);
    else if (local && playing) tick = requestAnimationFrame(next);
    return () => {
      if (v.cancelVideoFrameCallback) v.cancelVideoFrameCallback(tick);
      else cancelAnimationFrame(tick);
    };
  }, [playing, local]);
  function seek(to) {
    const v = clip.current;
    if (!v.duration) return;
    v.pause();
    v.currentTime = ((to % v.duration) + v.duration) % v.duration;
  }
  function toggle() {
    const v = clip.current;
    if (v.paused) v.play().catch(() => fail(true));
    else v.pause();
  }
  if (error)
    return (
      <div className="model orbit-error">
        Ролик недоступен. Выберите 2D или 3D.
      </div>
    );
  return (
    <div className="orbit">
      <div
        className="model"
        role="group"
        aria-label={"Обзор 360° · " + name}
        tabIndex={0}
        onPointerDown={(e) => {
          const v = clip.current;
          v.pause();
          drag.current = [e.clientX, v.currentTime];
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          if (drag.current)
            seek(
              drag.current[1] +
                ((e.clientX - drag.current[0]) / e.currentTarget.clientWidth) *
                  clip.current.duration,
            );
        }}
        onPointerCancel={() => (drag.current = null)}
        onPointerUp={() => (drag.current = null)}
        onKeyDown={(e) => {
          if (["ArrowLeft", "ArrowRight", "Home", " "].includes(e.key)) {
            e.preventDefault();
            if (e.key === " ") toggle();
            else
              seek(
                e.key === "Home"
                  ? 0
                  : clip.current.currentTime +
                      (e.key === "ArrowLeft" ? -1 : 1) / 48,
              );
          }
        }}
      >
        <video
          ref={clip}
          muted
          playsInline
          loop
          preload="auto"
          aria-hidden="true"
          onLoadedData={show}
          onSeeked={show}
          onError={() => fail(true)}
          onPlay={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
          className={local ? "source-clip" : ""}
          src={local ? import.meta.env.BASE_URL + "spins/highball.mp4" : src}
        />
        {local && (
          <canvas ref={canvas} width={360} height={480} aria-hidden="true" />
        )}
      </div>
      <div className="orbit-actions">
        <button
          className="icon"
          aria-label={playing ? "Пауза" : "Вращать"}
          onClick={toggle}
        >
          {playing ? <Pause /> : <Play />}
        </button>
        <button
          className="icon"
          aria-label="Вид спереди"
          onClick={() => seek(0)}
        >
          <RotateCcw />
        </button>
      </div>
    </div>
  );
}

export function Presentation({ r }) {
  const [selected, select] = useState("");
  const view = selected || (r.photo ? "2D" : "3D");
  const variant = look(r);
  const clip =
    r.orbit ||
    (!variant.tea &&
    variant.glass === "tall" &&
    ["cola", "gold"].includes(variant.tone) &&
    !r.prep &&
    /коктейл|cocktail/i.test(r.cat)
      ? "highball"
      : "");
  const still = (
    <div className="model">
      <img src={imagePath(r, true)} alt={"Иллюстрация · " + r.name} />
    </div>
  );
  return (
    <>
      {view === "2D" ? (
        <Photo r={r}>{still}</Photo>
      ) : view === "360°" && clip ? (
        <Orbit src={clip} name={r.name} />
      ) : (
        <Model r={r} />
      )}
      <div className="views" role="group" aria-label="Вид напитка">
        {(clip ? ["2D", "3D", "360°"] : ["2D", "3D"]).map((key) => (
          <button
            key={key}
            aria-pressed={view === key}
            onClick={() => select(key)}
          >
            {key}
          </button>
        ))}
      </div>
    </>
  );
}

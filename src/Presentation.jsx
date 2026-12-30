import React, { useEffect, useRef, useState } from "react";
import { Pause, Play, RotateCcw } from "lucide-react";
import { Model } from "./ui";
import { Photo } from "./photos";
import { stillPath } from "./still";
import { look } from "./style";

import { turntable } from "./turntable";
function Orbit({ src, name, tone }) {
  const canvas = useRef(null),
    video = useRef(null),
    motion = useRef(null),
    drag = useRef(null);
  const [error, fail] = useState(false),
    [playing, setPlaying] = useState(false),
    [ready, setReady] = useState(false);
  const [fallback, setFallback] = useState(
    () => !window.WebGL2RenderingContext,
  );
  const packed = src === "highball" && fallback;
  const builtin = src === "highball" && !fallback;
  const pending = useRef(null);
  function unpack() {
    const v = video.current;
    if (!packed || !v || v.readyState < 2 || !canvas.current) return;
    const w = v.videoWidth / 2,
      h = v.videoHeight,
      c = canvas.current;
    if (c.width !== w || c.height !== h) {
      c.width = w;
      c.height = h;
    }
    const ctx = c.getContext("2d", { willReadFrequently: true });
    ctx.drawImage(v, w, 0, w, h, 0, 0, w, h);
    const mask = ctx.getImageData(0, 0, w, h).data;
    ctx.drawImage(v, 0, 0, w, h, 0, 0, w, h);
    const frame = ctx.getImageData(0, 0, w, h);
    for (let i = 0; i < mask.length; i += 4)
      frame.data[i + 3] = mask[i] < 6 ? 0 : mask[i] > 249 ? 255 : mask[i];
    ctx.putImageData(frame, 0, 0);
  }
  useEffect(() => {
    if (!packed || !playing || error) return;
    const v = video.current;
    let frame;
    function next() {
      unpack();
      frame = v.requestVideoFrameCallback
        ? v.requestVideoFrameCallback(next)
        : requestAnimationFrame(next);
    }
    next();
    return () =>
      v.cancelVideoFrameCallback
        ? v.cancelVideoFrameCallback(frame)
        : cancelAnimationFrame(frame);
  }, [packed, playing, error]);
  function seekVideo(turn) {
    const v = video.current;
    if (v.seeking) {
      pending.current = turn;
      return;
    }
    v.currentTime = (turn - Math.floor(turn)) * v.duration;
  }
  function sought() {
    unpack();
    const next = pending.current;
    pending.current = null;
    if (next !== null) seekVideo(next);
  }

  useEffect(() => {
    if (!builtin || error) return;
    const node = canvas.current;
    let disposed = false,
      model,
      observer;
    function unavailable() {
      if (!disposed) {
        setPlaying(false);
        setReady(false);
        setFallback(true);
      }
    }
    node.addEventListener("webglcontextlost", unavailable);
    import("./highball.js")
      .then(({ createHighball }) => {
        if (disposed) return;
        model = createHighball(node, tone);
        motion.current = turntable(
          model.draw,
          matchMedia("(prefers-reduced-motion: reduce)"),
        );
        observer = new ResizeObserver(() =>
          model.draw(motion.current.position),
        );
        observer.observe(node);
        model.draw(0);
        setReady(true);
      })
      .catch(unavailable);
    return () => {
      disposed = true;
      observer?.disconnect();
      motion.current?.dispose();
      motion.current = null;
      model?.dispose();
      node.removeEventListener("webglcontextlost", unavailable);
    };
  }, [builtin, tone, error]);

  function play(active) {
    if (builtin) {
      motion.current?.play(active);
      setPlaying(active);
    } else if (active) video.current.play().catch(() => fail(true));
    else video.current.pause();
  }
  function position() {
    return builtin
      ? motion.current.position
      : video.current.currentTime / video.current.duration;
  }
  function seek(turn) {
    if (builtin) motion.current.seek(turn);
    else seekVideo(turn);
  }
  function reset() {
    play(false);
    if (builtin) motion.current.home();
    else seek(0);
  }
  if (error)
    return (
      <div className="model orbit-error">
        Обзор недоступен. Выберите 2D или 3D.
      </div>
    );
  return (
    <div className="orbit">
      <div
        className="model"
        role="group"
        tabIndex={0}
        aria-label={"Обзор 360° · " + name}
        aria-busy={!ready}
        onPointerDown={(e) => {
          if (!ready || !e.isPrimary || e.button !== 0) return;
          play(false);
          drag.current = { id: e.pointerId, x: e.clientX, start: position() };
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          const d = drag.current;
          if (d?.id === e.pointerId)
            seek(d.start + (e.clientX - d.x) / e.currentTarget.clientWidth);
        }}
        onLostPointerCapture={() => (drag.current = null)}
        onPointerUp={() => (drag.current = null)}
        onPointerCancel={() => (drag.current = null)}
        onKeyDown={(e) => {
          if (
            !ready ||
            !["ArrowLeft", "ArrowRight", "Home", " "].includes(e.key)
          )
            return;
          e.preventDefault();
          if (e.key === " ") {
            if (!e.repeat) play(!playing);
          } else if (e.key === "Home") reset();
          else {
            if (playing) play(false);
            const step =
              ((e.key === "ArrowLeft" ? -1 : 1) * (e.shiftKey ? 15 : 1)) / 360;
            if (builtin) motion.current.step(step);
            else seek(position() + step);
          }
        }}
      >
        {(builtin || packed) && (
          <canvas
            key={builtin ? "gl" : "fallback"}
            ref={canvas}
            aria-hidden="true"
          />
        )}
        {!builtin && (
          <video
            ref={video}
            className={packed ? "packed" : ""}
            src={
              packed ? import.meta.env.BASE_URL + "spins/highball-720.mp4" : src
            }
            muted
            playsInline
            loop
            preload="auto"
            aria-hidden="true"
            onLoadedData={() => {
              unpack();
              setReady(true);
            }}
            onSeeked={sought}
            onError={() => fail(true)}
            onPlay={() => setPlaying(true)}
            onPause={() => {
              unpack();
              setPlaying(false);
            }}
          />
        )}
      </div>
      <div className="orbit-actions">
        <button
          disabled={!ready}
          className="icon"
          aria-label={playing ? "Пауза" : "Вращать"}
          onClick={() => play(!playing)}
        >
          {playing ? <Pause /> : <Play />}
        </button>
        <button
          disabled={!ready}
          className="icon"
          aria-label="Вид спереди"
          onClick={reset}
        >
          <RotateCcw />
        </button>
      </div>
    </div>
  );
}

export function Still({ r }) {
  if (!r) return null;
  return (
    <Photo r={r} key={r.id + r.photo}>
      <div className="model still">
        <img src={stillPath(r)} alt={"Иллюстрация · " + r.name} />
      </div>
    </Photo>
  );
}

export function Presentation({ r }) {
  const [selected, select] = useState("");
  if (r.prep) return <Still r={r} />;
  const view = selected || "2D";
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
  return (
    <>
      {view === "2D" ? (
        <Still r={r} />
      ) : view === "360°" && clip ? (
        <Orbit src={clip} name={r.name} tone={variant.tone} />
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

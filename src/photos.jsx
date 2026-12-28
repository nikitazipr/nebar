import { useState, useEffect, useRef } from "react";
import { api } from "./api";

// Deduplicate concurrent requests for a drawing used by the list and detail view.
const pending = new Map();
function fetchPhoto(r) {
  const key = r.id + r.photo;
  if (!pending.has(key))
    pending.set(
      key,
      api("photo", { id: r.id, ref: r.photo })
        .then((value) => value.photo)
        .finally(() => pending.delete(key)),
    );
  return pending.get(key);
}
export function Photo({ r, children, thumbnail = false }) {
  const ref = useRef(null);
  const [src, set] = useState("");
  const [loaded, ready] = useState(false);
  useEffect(() => {
    const node = ref.current;
    if (!node || !r?.photo) return;
    let cancelled = false;
    const observer = new IntersectionObserver((entries) => {
      if (!entries[0].isIntersecting) return;
      observer.disconnect();
      if (
        r.photo.startsWith("embedded:") ||
        r.photo.startsWith("https://iimg.su/i/")
      )
        fetchPhoto(r)
          .then((url) => {
            if (!cancelled) set(url);
          })
          .catch(() => {});
      else if (r.photo.startsWith("https://")) set(r.photo);
    });
    observer.observe(node);
    return () => {
      cancelled = true;
      observer.disconnect();
    };
  }, [r?.id, r?.photo]);
  if (!r?.photo) return children;
  return (
    <div ref={ref} className={"photo " + (thumbnail ? "mini" : "large")}>
      {!loaded && children}
      {src && (
        <img
          className="original"
          referrerPolicy="no-referrer"
          alt={r.name}
          src={src}
          decoding="async"
          style={{ opacity: loaded ? 1 : 0 }}
          onLoad={() => ready(true)}
          onError={() => {
            ready(false);
            set("");
          }}
        />
      )}
    </div>
  );
}

// Render the same fixed geometry for clients without WebGL. The right half
// stores alpha as luminance so H.264 works on both iOS and Android.
import { chromium } from "playwright";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdirSync } from "node:fs";

const width = 224,
  height = 352,
  count = 720;
const browser = await chromium.launch({
  executablePath: process.env.CHROME,
  args: ["--enable-unsafe-swiftshader"],
});
mkdirSync("public/spins", { recursive: true });
try {
  const page = await browser.newPage({ deviceScaleFactor: 1 });
  await page.goto("http://127.0.0.1:5173/");
  await page.evaluate(
    async ({ width, height }) => {
      const { createHighball } = await import("/src/highball.js");
      const canvas = document.createElement("canvas");
      canvas.style.cssText =
        "position:fixed;inset:0;width:" + width + "px;height:" + height + "px";
      document.body.append(canvas);
      const scene = createHighball(canvas, "cola");
      const packed = document.createElement("canvas");
      packed.width = width * 2;
      packed.height = height;
      const ctx = packed.getContext("2d", { willReadFrequently: true });
      window.renderFrame = (turn) => {
        scene.draw(turn);
        ctx.clearRect(0, 0, width, height);
        ctx.drawImage(canvas, 0, 0);
        const data = ctx.getImageData(0, 0, width * 2, height);
        const a = data.data;
        for (let row = 0; row < height; row++) {
          for (let x = 0; x < width; x++) {
            const p = 4 * (row * 2 * width + x),
              t = p + width * 4;
            a[t] = a[t + 1] = a[t + 2] = a[p + 3];
            a[t + 3] = a[p + 3] = 255;
          }
        }
        ctx.putImageData(data, 0, 0);
        return packed.toDataURL("image/png").split(",")[1];
      };
    },
    { width, height },
  );
  const ff = spawn(
    process.env.FFMPEG || "ffmpeg",
    [
      "-loglevel",
      "error",
      "-y",
      "-f",
      "image2pipe",
      "-framerate",
      "60",
      "-i",
      "pipe:0",
      "-an",
      "-pix_fmt",
      "yuv420p",
      "-c:v",
      "libx264",
      "-crf",
      "18",
      "-g",
      "8",
      "-bf",
      "0",
      "-movflags",
      "+faststart",
      "public/spins/highball-720.mp4",
    ],
    { stdio: ["pipe", "inherit", "inherit"] },
  );
  const done = once(ff, "close");
  try {
    for (let i = 0; i < count; i++) {
      const png = await page.evaluate(
        (turn) => window.renderFrame(turn),
        i / count,
      );
      if (!ff.stdin.write(Buffer.from(png, "base64")))
        await once(ff.stdin, "drain");
      if (i % 120 === 0) console.log(i, "/", count);
    }
  } finally {
    ff.stdin.end();
  }
  if ((await done)[0] !== 0) throw Error("Encoding failed");
} finally {
  await browser.close();
}

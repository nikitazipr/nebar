// Convert two 4x4 blue-screen turntable sheets into a scrub-friendly 8 second loop.
// node scripts/spin.mjs back.jpg front.jpg public/spins/highball.mp4
import { spawnSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
const [back, front, out] = process.argv.slice(2);
if (!out) throw Error("Specify the back and front sheets and an output file");
mkdirSync(dirname(out), { recursive: true });
const order = [26, 27, 28, 31, 0, 6, 7, 8, 9, 10, 11, 13, 16, 22, 24, 25];
const frames = [];
function ff(args, input) {
  const r = spawnSync(
    process.env.FFMPEG || "ffmpeg",
    ["-v", "error", ...args],
    { input, maxBuffer: 64 * 1024 * 1024 },
  );
  if (r.status !== 0) throw Error(r.stderr?.toString() || "FFmpeg is required");
  return r.stdout;
}
for (const i of order) {
  const x = i % 4,
    y = Math.floor((i % 16) / 4);
  const filter =
    "crop=iw/4:ih/4:iw*" +
    x +
    "/4:ih*" +
    y +
    "/4,scale=480:480,crop=360:480:60:0";
  frames.push(
    ff([
      "-i",
      i >= 16 ? front : back,
      "-vf",
      filter,
      "-frames:v",
      "1",
      "-f",
      "rawvideo",
      "-pix_fmt",
      "yuv420p",
      "-",
    ]),
  );
}
// Extend on both sides before motion estimation to interpolate the closing seam too.
ff(
  [
    "-y",
    "-f",
    "rawvideo",
    "-pix_fmt",
    "yuv420p",
    "-s",
    "360x480",
    "-framerate",
    "2",
    "-i",
    "-",
    "-vf",
    "minterpolate=fps=48:mi_mode=mci:mc_mode=aobmc:me_mode=bidir:vsbmc=1:scd=none,trim=start_frame=24:end_frame=408,setpts=PTS-STARTPTS",
    "-an",
    "-c:v",
    "libx264",
    "-crf",
    "17",
    "-g",
    "12",
    "-movflags",
    "+faststart",
    out,
  ],
  Buffer.concat([frames.at(-1), ...frames, ...frames.slice(0, 3)]),
);

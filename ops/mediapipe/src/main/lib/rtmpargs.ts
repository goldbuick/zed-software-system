/** Pure ffmpeg argv builders for RTMP egress (testable). */

export type MS_RTMP_ARG_OPTS = {
  width: number
  height: number
  fps: number
  bitratek: number
  /** ffmpeg TCP listen URL for live PCM (s16le stereo 48k). */
  livepcmurl: string
  /** When set, second AAC track (VOD / synth-only). */
  vodpcmurl?: string
  dest: string
}

/**
 * Audio TCP listen inputs must come before video pipe:0 so ffmpeg binds
 * listen ports before blocking on stdin (avoids start_egress deadlock).
 */
export function buildrtmpegressargs(opts: MS_RTMP_ARG_OPTS): string[] {
  const args: string[] = ['-hide_banner', '-loglevel', 'error']

  // Input 0: live PCM
  args.push(
    '-f',
    's16le',
    '-ar',
    '48000',
    '-ac',
    '2',
    '-i',
    opts.livepcmurl,
  )

  // Input 1 (optional): VOD PCM
  if (opts.vodpcmurl) {
    args.push(
      '-f',
      's16le',
      '-ar',
      '48000',
      '-ac',
      '2',
      '-i',
      opts.vodpcmurl,
    )
  }

  // Last input: video on stdin
  const videoindex = opts.vodpcmurl ? 2 : 1
  args.push(
    '-f',
    'rawvideo',
    '-pix_fmt',
    'rgba',
    '-s',
    `${opts.width}x${opts.height}`,
    '-r',
    String(opts.fps),
    '-i',
    'pipe:0',
    '-map',
    `${videoindex}:v:0`,
    '-map',
    '0:a:0',
  )
  if (opts.vodpcmurl) {
    args.push('-map', '1:a:0')
  }
  args.push(
    '-c:v',
    'libx264',
    '-preset',
    'veryfast',
    '-tune',
    'zerolatency',
    '-b:v',
    `${opts.bitratek}k`,
    '-maxrate',
    `${opts.bitratek}k`,
    '-bufsize',
    `${opts.bitratek * 2}k`,
    '-pix_fmt',
    'yuv420p',
    '-g',
    String(opts.fps * 2),
    '-c:a',
    'aac',
    '-b:a',
    '160k',
    '-f',
    'flv',
    opts.dest,
  )
  return args
}

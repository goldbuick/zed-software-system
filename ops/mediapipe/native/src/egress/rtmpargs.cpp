#include "egress/rtmpargs.h"

#include "paths.h"
#include "store/jsvalue.h"

namespace mediapipe {

std::vector<std::string> buildrtmpegressargs(const RtmpArgOpts& opts) {
  const bool dual = !opts.vodpcmurl.empty();
  std::vector<std::string> args = {"-hide_banner", "-loglevel", "error"};

  args.insert(args.end(), {"-f", "s16le", "-ar", "48000", "-ac", "2", "-i",
                           opts.livepcmurl});
  if (dual) {
    args.insert(args.end(), {"-f", "s16le", "-ar", "48000", "-ac", "2", "-i",
                             opts.vodpcmurl});
  }

  const std::string videoindex = dual ? "2" : "1";
  const std::string bitrate = jsnumbertostring(opts.bitratek) + "k";
  args.insert(args.end(), {"-f", "rawvideo", "-pix_fmt", "yuv420p", "-s",
                           jsnumbertostring(opts.width) + "x" +
                               jsnumbertostring(opts.height),
                           "-r", jsnumbertostring(opts.fps), "-i", "pipe:0",
                           "-map", videoindex + ":v:0", "-map", "0:a:0"});
  if (dual) {
    args.insert(args.end(), {"-map", "1:a:0"});
  }
  const std::string gop = jsnumbertostring(opts.fps * 2);
  args.insert(args.end(), {"-c:v",
                           "libx264",
                           "-preset",
                           "veryfast",
                           "-tune",
                           "zerolatency",
                           "-profile:v",
                           "high",
                           "-threads",
                           "0",
                           "-b:v",
                           bitrate,
                           "-maxrate",
                           bitrate,
                           "-bufsize",
                           jsnumbertostring(opts.bitratek * 2) + "k",
                           "-pix_fmt",
                           "yuv420p",
                           "-g",
                           gop,
                           "-keyint_min",
                           gop,
                           "-sc_threshold",
                           "0",
                           "-colorspace",
                           "bt709",
                           "-color_primaries",
                           "bt709",
                           "-color_trc",
                           "bt709",
                           "-color_range",
                           "tv",
                           "-c:a",
                           "aac",
                           "-b:a",
                           "160k",
                           "-f",
                           "flv",
                           opts.dest});
  return args;
}

std::string joinrtmpurl(const std::string& base, const std::string& key) {
  std::string trimmed = base;
  while (!trimmed.empty() && trimmed.back() == '/') {
    trimmed.pop_back();
  }
  const std::string k = trim(key);
  if (k.empty()) {
    return trimmed;
  }
  if (trimmed.find('?') != std::string::npos) {
    return trimmed + "&" + k;
  }
  return trimmed + "/" + k;
}

} // namespace mediapipe

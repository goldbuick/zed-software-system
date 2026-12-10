#include "fetch/ytdlpargs.h"

#include <algorithm>
#include <cmath>
#include <iterator>
#include <regex>

#include "store/jsvalue.h"
#include "store/queuestate.h"
#include "store/urlnormalize.h"

namespace mediapipe {

namespace {

// YouTube reports avc1/mp4a, TikTok reports h264/aac -- both decode as
// h264+aac.
const char* const VCODEC_H264 = "vcodec~='^(avc|h264)'";
const char* const ACODEC_AAC = "acodec~='^(mp4a|aac)'";
// Portrait sources run 576x1024; cap whichever axis is the short side.
const char* const YTDLP_SIZE_CAPS[] = {"height<=720", "width<=720"};

const char* const YTDLP_AUDIO_FORMAT =
    "bestaudio[ext=m4a]/bestaudio[acodec^=mp4a]/bestaudio";
const char* const SOUNDCLOUD_FORMATS_AAC =
    "http_aac,hls_aac,http_opus,hls_opus,http_mp3,hls_mp3";
const char* const SOUNDCLOUD_FORMATS_MP3 = "http_mp3,hls_mp3";
const char* const SOUNDCLOUD_FORMATS_OPUS_MP3 =
    "http_opus,hls_opus,http_mp3,hls_mp3";

// yt-dlp --ppa allows at most two names per flag; transcode splits across two.
const char* const FFMPEG_POST_ARGS_COPY =
    "Merger+VideoRemuxer:-c:v copy -c:a copy -movflags +faststart";
const char* const FFMPEG_TRANSCODE_FLAGS =
    "-c:v libx264 -preset ultrafast -crf 23 -pix_fmt yuv420p -c:a aac -b:a "
    "128k -movflags +faststart";
const char* const FFMPEG_POST_ARGS_AUDIO =
    "ExtractAudio+FixupM4a:-c:a aac -b:a 128k";

const char* const YOUTUBE_PLAYER_CLIENTS[] = {
    "default,-android_sdkless,-android_vr",
    "tv,web_creator",
    "web,web_creator",
    "mweb",
};

const double MQ_STATIC_FRAME_BITS_PER_PIXEL = 0.15;
const double MQ_PROBE_BATCH_BASE_MS = 30000;
const double MQ_PROBE_BATCH_PER_ENTRY_MS = 6000;
const double MQ_PROBE_BATCH_MAX_MS = 180000;
const size_t MQ_PROBE_ERROR_MAX = 90;

std::vector<std::string> ytdlpformatladder(const std::string& cap) {
  const std::string v = VCODEC_H264;
  const std::string a = ACODEC_AAC;
  return {
      "bestvideo[" + cap + "][" + v + "][ext=mp4]+bestaudio[" + a +
          "][ext=m4a]",
      "bestvideo[" + cap + "][" + v + "]+bestaudio",
      "best[" + cap + "][" + v + "][ext=mp4][" + a + "]",
      "best[" + cap + "]",
  };
}

std::string buildytdlpformat() {
  std::vector<std::vector<std::string>> ladders;
  for (const char* cap : YTDLP_SIZE_CAPS) {
    ladders.push_back(ytdlpformatladder(cap));
  }
  std::string out;
  for (size_t tier = 0; tier < ladders[0].size(); ++tier) {
    for (const auto& ladder : ladders) {
      if (!out.empty()) {
        out += '/';
      }
      out += ladder[tier];
    }
  }
  return out;
}

std::string youtubeplayerclient(int attempt) {
  const int count = static_cast<int>(std::size(YOUTUBE_PLAYER_CLIENTS));
  const int idx = ((attempt - 1) % count + count) % count;
  return std::string("youtube:player_client=") + YOUTUBE_PLAYER_CLIENTS[idx];
}

// path.extname(name).toLowerCase() for a bare file name.
std::string lowerextname(const std::string& name) {
  const size_t dot = name.rfind('.');
  if (dot == std::string::npos || dot == 0) {
    return std::string();
  }
  std::string ext = name.substr(dot);
  for (char& ch : ext) {
    if (ch >= 'A' && ch <= 'Z') {
      ch = static_cast<char>(ch - 'A' + 'a');
    }
  }
  return ext;
}

bool startswith(const std::string& value, const char* prefix) {
  return value.rfind(prefix, 0) == 0;
}

void applyytdlpbaseargs(std::vector<std::string>& args,
                        const std::string& jspath, int attempt,
                        const std::string& soundcloudformats) {
  args.insert(args.end(),
              {"--no-update", "--js-runtimes", jspath, "--remote-components",
               "ejs:github", "--extractor-args", youtubeplayerclient(attempt),
               "--extractor-args", "soundcloud:formats=" + soundcloudformats});
}

void applyytdlpdownloadargs(std::vector<std::string>& args, int attempt,
                            bool allowlong) {
  args.insert(args.end(), {"--retries", "10", "--fragment-retries", "10"});
  if (!allowlong) {
    args.push_back("--match-filter");
    args.push_back("duration <= " + jsnumbertostring(MQ_MAX_DURATION_SEC));
  }
  if (attempt > 1) {
    args.push_back("--sleep-requests");
    args.push_back("1");
  }
}

void applyytdlpcookies(std::vector<std::string>& args,
                       const std::string& browser, const std::string& url,
                       const std::string& cookiefile) {
  if (!mqurlwantscookies(url)) {
    return;
  }
  if (!cookiefile.empty()) {
    args.push_back("--cookies");
    args.push_back(cookiefile);
    return;
  }
  if (!browser.empty()) {
    args.push_back("--cookies-from-browser");
    args.push_back(browser);
  }
}

void pushpostprocessorargs(std::vector<std::string>& args,
                           const std::string& ppa) {
  args.push_back("--postprocessor-args");
  args.push_back(ppa);
}

} // namespace

const std::string& ytdlpformat() {
  static const std::string FORMAT = buildytdlpformat();
  return FORMAT;
}

const std::vector<YtdlpFormatTry>& ytdlpformattries() {
  static const std::vector<YtdlpFormatTry> TRIES = {
      {"video", ytdlpformat(), SOUNDCLOUD_FORMATS_AAC, "video"},
      {"audio", YTDLP_AUDIO_FORMAT, SOUNDCLOUD_FORMATS_AAC, "audio-aac"},
      {"audio", "bestaudio[ext=mp3]/bestaudio", SOUNDCLOUD_FORMATS_MP3,
       "audio-mp3"},
      {"audio", "bestaudio/best", SOUNDCLOUD_FORMATS_OPUS_MP3,
       "audio-opus-mp3"},
  };
  return TRIES;
}

std::vector<YtdlpFormatTry> ytdlpformattriesforurl(const std::string& url,
                                                   bool audioonly) {
  const auto& tries = ytdlpformattries();
  if (!audioonly && !mqismusicyoutubeurl(url)) {
    return tries;
  }
  std::vector<YtdlpFormatTry> out;
  std::copy_if(tries.begin(), tries.end(), std::back_inserter(out),
               [](const YtdlpFormatTry& t) { return t.profile == "audio"; });
  return out;
}

bool isstaticframevideo(double width, double height, double vbrkbps) {
  const double pixels = width * height;
  if (!std::isfinite(pixels) || pixels <= 0) {
    return false;
  }
  if (!std::isfinite(vbrkbps) || vbrkbps <= 0) {
    return false;
  }
  return (vbrkbps * 1000) / pixels < MQ_STATIC_FRAME_BITS_PER_PIXEL;
}

bool ismqmediafile(const std::string& name) {
  if (!startswith(name, "mq-")) {
    return false;
  }
  const std::string ext = lowerextname(name);
  return ext == ".mp4" || ext == ".m4a" || ext == ".mp3" || ext == ".opus" ||
         ext == ".webm" || ext == ".aac" || ext == ".ogg";
}

bool ismqartworkfile(const std::string& name) {
  if (!startswith(name, "mq-")) {
    return false;
  }
  const std::string ext = lowerextname(name);
  return ext == ".jpg" || ext == ".jpeg";
}

std::vector<std::string> buildytdlpargs(const YtdlpCtx& ctx,
                                        const YtdlpFormatTry& formattry) {
  std::vector<std::string> args;
  applyytdlpbaseargs(args, ctx.jspath, ctx.attempt,
                     formattry.soundcloudformats);
  applyytdlpdownloadargs(args, ctx.attempt, ctx.allowlong);
  applyytdlpcookies(args, ctx.cookiesbrowser, ctx.url, ctx.cookiesfile);
  if (formattry.profile == "audio") {
    args.insert(args.end(), {"-f", formattry.format, "--force-overwrites"});
    pushpostprocessorargs(args, FFMPEG_POST_ARGS_AUDIO);
  } else {
    args.insert(args.end(), {"-f", formattry.format, "--merge-output-format",
                             "mp4", "--force-overwrites"});
    if (ctx.attempt == 1) {
      pushpostprocessorargs(args, FFMPEG_POST_ARGS_COPY);
    } else {
      const std::string flags = FFMPEG_TRANSCODE_FLAGS;
      pushpostprocessorargs(args, "Merger+VideoRemuxer:" + flags);
      pushpostprocessorargs(args, "VideoConvertor:" + flags);
    }
  }
  args.insert(args.end(),
              {"--no-playlist", "--progress", "--newline", "--write-thumbnail",
               "--convert-thumbnails", "jpg", "--ffmpeg-location", ctx.ffdir,
               "-o", "mq-%(id)s.%(ext)s", "--print",
               "%(title)s\t%(artist)s\t%(album)s\t%(channel)s\t%(uploader)s",
               "--print", "after_move:filepath", ctx.url});
  return args;
}

std::vector<std::string> buildytdlpprobeargs(const YtdlpCtx& ctx) {
  std::vector<std::string> args;
  applyytdlpbaseargs(args, ctx.jspath, ctx.attempt, SOUNDCLOUD_FORMATS_AAC);
  applyytdlpcookies(args, ctx.cookiesbrowser, ctx.url, ctx.cookiesfile);
  args.insert(args.end(), {"--no-playlist", "--skip-download", "--print",
                           "title", "--print", "duration", "--print", "width",
                           "--print", "height", "--print", "vbr", ctx.url});
  return args;
}

std::vector<std::string> buildytdlpprobebatchargs(const YtdlpCtx& ctx,
                                                  double count) {
  std::vector<std::string> args;
  applyytdlpbaseargs(args, ctx.jspath, ctx.attempt, SOUNDCLOUD_FORMATS_AAC);
  applyytdlpcookies(args, ctx.cookiesbrowser, ctx.url, ctx.cookiesfile);
  args.insert(args.end(),
              {"--ignore-errors", "--yes-playlist", "-I",
               "1:" + jsnumbertostring(std::max(count, 1.0)), "--skip-download",
               "--print",
               "%(id)s\t%(webpage_url)s\t%(title)s\t%(duration)s\t%(width)s\t%"
               "(height)s\t%(vbr)s",
               ctx.url});
  return args;
}

std::vector<std::string> buildytdlpplaylistargs(const YtdlpCtx& ctx) {
  std::vector<std::string> args;
  applyytdlpbaseargs(args, ctx.jspath, ctx.attempt, SOUNDCLOUD_FORMATS_AAC);
  applyytdlpcookies(args, ctx.cookiesbrowser, ctx.url, ctx.cookiesfile);
  args.insert(args.end(),
              {"--flat-playlist", "--skip-download", "--print",
               "%(webpage_url)s\t%(url)s\t%(id)s\t%(title)s\t%(duration)s",
               ctx.url});
  return args;
}

std::vector<std::string> buildytdlpcookieexportargs(const std::string& jspath,
                                                    const std::string& browser,
                                                    const std::string& dest) {
  std::vector<std::string> args;
  applyytdlpbaseargs(args, jspath, 1, SOUNDCLOUD_FORMATS_AAC);
  args.insert(args.end(),
              {"--cookies-from-browser", browser, "--cookies", dest,
               "--skip-download", "--no-warnings", "--no-playlist", "--print",
               "id", "https://www.youtube.com/watch?v=jNQXAC9IVRw"});
  return args;
}

std::vector<std::string> buildytdlpwarmargs(const std::string& jspath) {
  std::vector<std::string> args;
  applyytdlpbaseargs(args, jspath, 1, SOUNDCLOUD_FORMATS_AAC);
  args.insert(args.end(), {"--skip-download", "--print", "id",
                           "https://www.youtube.com/watch?v=jNQXAC9IVRw"});
  return args;
}

double probebatchtimeoutms(double count) {
  const double scaled = MQ_PROBE_BATCH_BASE_MS +
                        std::max(count, 1.0) * MQ_PROBE_BATCH_PER_ENTRY_MS;
  return std::min(scaled, MQ_PROBE_BATCH_MAX_MS);
}

std::string probeerrormessage(const std::string& stderrtext, int code) {
  std::vector<std::string> lines;
  size_t start = 0;
  while (start <= stderrtext.size()) {
    size_t nl = stderrtext.find('\n', start);
    const bool last = nl == std::string::npos;
    if (last) {
      nl = stderrtext.size();
    }
    size_t end = nl;
    if (end > start && stderrtext[end - 1] == '\r') {
      --end;
    }
    const std::string line = jstrim(stderrtext.substr(start, end - start));
    if (!line.empty()) {
      lines.push_back(line);
    }
    if (last) {
      break;
    }
    start = nl + 1;
  }
  std::string picked;
  for (const std::string& line : lines) {
    if (line.find("ERROR:") != std::string::npos) {
      picked = line;
      break;
    }
  }
  if (picked.empty() && !lines.empty()) {
    picked = lines.back();
  }
  if (picked.empty()) {
    return "probe failed with status " + std::to_string(code);
  }
  static const std::regex ERROR_PREFIX(R"(^ERROR:\s*)");
  static const std::regex EXTRACTOR_PREFIX(R"(^\[[^\]]+\]\s*)");
  static const std::regex ID_PREFIX(R"(^[\w-]+:\s*)");
  static const std::regex REPORT_TAIL(R"(;\s*please report this issue.*$)",
                                      std::regex::icase);
  static const std::regex THIS_VIDEO(R"(^this video\b)", std::regex::icase);
  const auto once = std::regex_constants::format_first_only;
  std::string text = std::regex_replace(picked, ERROR_PREFIX, "", once);
  text = std::regex_replace(text, EXTRACTOR_PREFIX, "", once);
  text = std::regex_replace(text, ID_PREFIX, "", once);
  text = std::regex_replace(text, REPORT_TAIL, "", once);
  text = std::regex_replace(text, THIS_VIDEO, "this track", once);
  text = jstrim(text);
  if (text.empty()) {
    text = picked;
  }
  if (jslength(text) <= MQ_PROBE_ERROR_MAX) {
    return text;
  }
  return jsslice(text, MQ_PROBE_ERROR_MAX - 3) + "...";
}

} // namespace mediapipe

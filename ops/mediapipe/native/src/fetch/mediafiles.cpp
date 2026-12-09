#include "fetch/mediafiles.h"

#include <filesystem>
#include <fstream>
#include <set>

#include "fetch/subprocess.h"
#include "fetch/ytdlpargs.h"
#include "store/jsvalue.h"
#include "store/urlnormalize.h"

namespace mediapipe {

namespace fs = std::filesystem;

namespace {

const char* platformdir() {
#if defined(__APPLE__)
#if defined(__aarch64__) || defined(__arm64__)
  return "darwin-arm64";
#else
  return "darwin-x64";
#endif
#elif defined(_WIN32)
  return "win32-x64";
#else
  return "linux-x64";
#endif
}

std::string exename(const char* name) {
#if defined(_WIN32)
  return std::string(name) + ".exe";
#else
  return name;
#endif
}

std::string binpath(const std::string& resourceroot, const std::string& name) {
  const fs::path packaged = fs::path(resourceroot) / "bin" / name;
  if (fs::exists(packaged)) {
    return packaged.string();
  }
  return (fs::path(resourceroot) / "vendor" / platformdir() / name).string();
}

bool endswith(const std::string& value, const char* suffix) {
  const std::string tail = suffix;
  return value.size() >= tail.size() &&
         value.compare(value.size() - tail.size(), tail.size(), tail) == 0;
}

bool ispartialfilename(const std::string& name) {
  return endswith(name, ".part") || endswith(name, ".ytdl") ||
         endswith(name, ".temp");
}

std::string lowerext(const std::string& filepath) {
  return jsasciilower(fs::path(filepath).extension().string());
}

std::string normalpath(const std::string& filepath) {
  return fs::path(filepath).lexically_normal().string();
}

bool mp4containervalid(const std::string& filepath) {
  std::ifstream file(filepath, std::ios::binary);
  char buf[12] = {};
  file.read(buf, sizeof(buf));
  if (file.gcount() < 12) {
    return false;
  }
  return std::string(buf + 4, 4) == "ftyp";
}

std::string trimlower(const std::string& value) {
  return jsasciilower(jstrim(value));
}

} // namespace

std::string resolveytdlp(const std::string& resourceroot) {
  return binpath(resourceroot, exename("yt-dlp"));
}

std::string resolveffmpeg(const std::string& resourceroot) {
  return binpath(resourceroot, exename("ffmpeg"));
}

std::string resolvedeno(const std::string& resourceroot) {
  return binpath(resourceroot, exename("deno"));
}

std::string resolveffprobe(const std::string& ffmpeg) {
  const fs::path probe = fs::path(ffmpeg).parent_path() / exename("ffprobe");
  if (fs::exists(probe)) {
    return probe.string();
  }
  return "ffprobe";
}

std::string resolveartworkpath(const std::string& mediapath) {
  const std::string trimmed = jstrim(mediapath);
  if (trimmed.empty()) {
    return std::string();
  }
  const fs::path media(trimmed);
  const std::string base = media.stem().string();
  if (base.rfind("mq-", 0) != 0) {
    return std::string();
  }
  for (const char* ext : {".jpg", ".jpeg"}) {
    const fs::path candidate = media.parent_path() / (base + ext);
    if (fs::is_regular_file(candidate)) {
      return candidate.string();
    }
  }
  return std::string();
}

bool removefilepath(const std::string& filepath) {
  if (filepath.empty() || !fs::exists(filepath)) {
    return false;
  }
  std::error_code ignored;
  fs::remove(filepath, ignored);
  return true;
}

int removepartialfiles(const std::string& cachedir,
                       const std::vector<std::string>& protectpaths) {
  int deleted = 0;
  if (!fs::exists(cachedir)) {
    return deleted;
  }
  std::set<std::string> protectedset;
  for (const std::string& filepath : protectpaths) {
    if (!filepath.empty()) {
      protectedset.insert(normalpath(filepath));
    }
  }
  for (const auto& entry : fs::directory_iterator(cachedir)) {
    if (!entry.is_regular_file()) {
      continue;
    }
    const std::string filepath = entry.path().string();
    if (protectedset.count(normalpath(filepath))) {
      continue;
    }
    const std::string name = entry.path().filename().string();
    if (ispartialfilename(name) || ismqmediafile(name)) {
      std::error_code ignored;
      fs::remove(entry.path(), ignored);
      deleted += 1;
    }
  }
  return deleted;
}

int removemqmediafiles(const std::string& cachedir, bool includepartials) {
  int deleted = 0;
  if (!fs::exists(cachedir)) {
    return deleted;
  }
  for (const auto& entry : fs::directory_iterator(cachedir)) {
    if (!entry.is_regular_file()) {
      continue;
    }
    const std::string name = entry.path().filename().string();
    const bool remove = ismqartworkfile(name) || ismqmediafile(name) ||
                        (includepartials && ispartialfilename(name));
    if (remove) {
      std::error_code ignored;
      fs::remove(entry.path(), ignored);
      deleted += 1;
    }
  }
  return deleted;
}

uint64_t mediafilebytes(const std::string& cachedir) {
  uint64_t total = 0;
  if (!fs::exists(cachedir)) {
    return total;
  }
  for (const auto& entry : fs::directory_iterator(cachedir)) {
    if (!ismqmediafile(entry.path().filename().string())) {
      continue;
    }
    if (!entry.is_regular_file()) {
      continue;
    }
    total += entry.file_size();
  }
  return total;
}

MediaProbe parseffprobestreams(const std::string& out) {
  // Cover / still image streams ffprobe reports as video.
  static const std::set<std::string> COVER_ART_VIDEO_CODECS = {
      "mjpeg", "png", "bmp", "gif", "webp", "tiff", "rawvideo"};
  MediaProbe probe;
  size_t start = 0;
  const std::string text = jstrim(out);
  while (start <= text.size()) {
    size_t nl = text.find('\n', start);
    if (nl == std::string::npos) {
      nl = text.size();
    }
    const std::string line = jstrim(text.substr(start, nl - start));
    start = nl + 1;
    if (line.empty()) {
      continue;
    }
    std::vector<std::string> parts;
    size_t from = 0;
    while (true) {
      const size_t comma = line.find(',', from);
      parts.push_back(line.substr(from, comma - from));
      if (comma == std::string::npos) {
        break;
      }
      from = comma + 1;
    }
    const std::string codec = trimlower(parts[0]);
    const std::string kind =
        trimlower(parts.size() > 1 && !parts[1].empty() ? parts[1] : parts[0]);
    if (kind == "audio" || codec == "audio") {
      probe.hasaudio = true;
      continue;
    }
    if (kind == "video" || (parts.size() == 1 && codec == "video")) {
      // codec_type-only lines from older probes count as real video.
      if (parts.size() == 1 || !COVER_ART_VIDEO_CODECS.count(codec)) {
        probe.hasvideo = true;
      }
    }
  }
  return probe;
}

MediaProbe probemediafile(const std::string& ffprobe,
                          const std::string& filepath) {
  if (ffprobe.empty() || !fs::exists(filepath)) {
    return MediaProbe{};
  }
  SubprocessOpts opts;
  opts.argv = {ffprobe, "-hide_banner",  "-loglevel",
               "error", "-show_entries", "stream=codec_name,codec_type",
               "-of",   "csv=p=0",       filepath};
  const SubprocessResult result = runsubprocess(opts);
  if (!result.spawnerror.empty() || result.code != 0) {
    return MediaProbe{};
  }
  return parseffprobestreams(result.stdouttext);
}

bool mediaisaudioonly(const std::string& filepath, const MediaProbe& probe,
                      const std::string& profile) {
  if (!probe.hasaudio) {
    return false;
  }
  if (profile == "audio") {
    return true;
  }
  const std::string ext = lowerext(filepath);
  if (ext == ".m4a" || ext == ".mp3" || ext == ".opus" || ext == ".ogg" ||
      ext == ".aac") {
    return true;
  }
  return !probe.hasvideo;
}

bool validatemediafile(const std::string& filepath, const MediaProbe& probe) {
  if (!fs::exists(filepath)) {
    return false;
  }
  if (fs::file_size(filepath) < 1) {
    return false;
  }
  if (probe.hasvideo && lowerext(filepath) == ".mp4") {
    return mp4containervalid(filepath);
  }
  return probe.hasaudio;
}

} // namespace mediapipe

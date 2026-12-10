#include "egress/ffmpegtools.h"

#include <cstdlib>
#include <filesystem>
#include <map>
#include <mutex>
#include <regex>
#include <system_error>

#ifdef _WIN32
#include <process.h>
#else
#include <unistd.h>
#endif

#include "fetch/mediafiles.h"
#include "fetch/subprocess.h"
#include "paths.h"

namespace fs = std::filesystem;

namespace mediapipe {

namespace {

const int FFMPEG_MIN_MAJOR = 8;
const int FFMPEG_VERSION_TIMEOUT_MS = 10000;
const int DUAL_PROBE_TIMEOUT_MS = 20000;

int readffmpegmajor(const std::string& binpath) {
  SubprocessOpts opts;
  opts.argv = {binpath, "-version"};
  opts.timeoutms = FFMPEG_VERSION_TIMEOUT_MS;
  const SubprocessResult result = runsubprocess(opts);
  if (!result.spawnerror.empty() || result.code != 0) {
    return 0;
  }
  static const std::regex VERSION("ffmpeg version (\\d+)");
  std::smatch match;
  if (!std::regex_search(result.stdouttext, match, VERSION)) {
    return 0;
  }
  return std::atoi(match[1].str().c_str());
}

int processid() {
#ifdef _WIN32
  return _getpid();
#else
  return int(getpid());
#endif
}

} // namespace

std::string resolveegressffmpeg(const std::string& resourceroot) {
  const char* raw = std::getenv("MP_FFMPEG");
  const std::string override = trim(raw ? raw : "");
  std::error_code ec;
  if (!override.empty() && fs::exists(override, ec)) {
    return override;
  }
  const std::string bundled = resolveffmpeg(resourceroot);
  if (fs::exists(bundled, ec) && readffmpegmajor(bundled) >= FFMPEG_MIN_MAJOR) {
    return bundled;
  }
#ifdef _WIN32
  return "ffmpeg.exe";
#else
  return "ffmpeg";
#endif
}

bool probedualaudioflv(const std::string& ffmpeg) {
  static std::mutex mu;
  static std::map<std::string, bool> cache;
  const std::string key = trim(ffmpeg);
  if (key.empty()) {
    return false;
  }
  {
    std::lock_guard<std::mutex> lock(mu);
    const auto hit = cache.find(key);
    if (hit != cache.end()) {
      return hit->second;
    }
  }
  const fs::path outpath =
      fs::temp_directory_path() /
      ("mp-dual-flv-probe-" + std::to_string(processid()) + ".flv");
  SubprocessOpts opts;
  opts.argv = {
      key,    "-hide_banner", "-loglevel", "error",
      "-f",   "lavfi",        "-i",        "anullsrc=r=48000:cl=stereo",
      "-f",   "lavfi",        "-i",        "anullsrc=r=48000:cl=stereo",
      "-map", "0:a",          "-map",      "1:a",
      "-c:a", "aac",          "-t",        "0.05",
      "-f",   "flv",          "-y",        outpath.string()};
  opts.timeoutms = DUAL_PROBE_TIMEOUT_MS;
  const SubprocessResult result = runsubprocess(opts);
  const bool ok =
      result.spawnerror.empty() && !result.timedout && result.code == 0;
  std::error_code ec;
  fs::remove(outpath, ec);
  std::lock_guard<std::mutex> lock(mu);
  cache[key] = ok;
  return ok;
}

} // namespace mediapipe

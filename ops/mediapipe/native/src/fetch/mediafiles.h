#pragma once

#include <cstdint>
#include <string>
#include <vector>

namespace mediapipe {

struct MediaProbe {
  bool hasvideo = false;
  bool hasaudio = false;
};

// Sidecar resolution: <resources>/bin/<name> when packaged, else
// <resources>/vendor/<platform>/<name> (what fetch-binaries refreshes).
std::string resolveytdlp(const std::string& resourceroot);
std::string resolveffmpeg(const std::string& resourceroot);
std::string resolvedeno(const std::string& resourceroot);
// ffprobe next to ffmpeg, else bare "ffprobe" from PATH.
std::string resolveffprobe(const std::string& ffmpeg);

std::string resolveartworkpath(const std::string& mediapath);
int removepartialfiles(const std::string& cachedir,
                       const std::vector<std::string>& protectpaths);
int removemqmediafiles(const std::string& cachedir, bool includepartials);
uint64_t mediafilebytes(const std::string& cachedir);
bool removefilepath(const std::string& filepath);

// ffprobe `-show_entries stream=codec_name,codec_type -of csv=p=0` stdout.
MediaProbe parseffprobestreams(const std::string& out);
MediaProbe probemediafile(const std::string& ffprobe,
                          const std::string& filepath);
bool mediaisaudioonly(const std::string& filepath, const MediaProbe& probe,
                      const std::string& profile);
bool validatemediafile(const std::string& filepath, const MediaProbe& probe);

} // namespace mediapipe

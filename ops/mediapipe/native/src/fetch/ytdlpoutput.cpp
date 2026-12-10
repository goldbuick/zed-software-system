#include "fetch/ytdlpoutput.h"

#include <cmath>

#include <nlohmann/json.hpp>

#include "fetch/ytdlpargs.h"
#include "store/jsvalue.h"
#include "store/queuestate.h"
#include "store/urlnormalize.h"

namespace mediapipe {

namespace {

bool contains(const std::string& text, const char* needle) {
  return text.find(needle) != std::string::npos;
}

bool asciispace(char ch) {
  return ch == ' ' || ch == '\t' || ch == '\n' || ch == '\r' || ch == '\f' ||
         ch == '\v';
}

std::string ytdlpmetafield(const std::string& raw) {
  const std::string trimmed = jstrim(raw);
  if (trimmed.empty() || trimmed == "NA" || trimmed == "None") {
    return std::string();
  }
  return jsslice(trimmed, 120);
}

std::vector<std::string> splittabs(const std::string& text) {
  std::vector<std::string> parts;
  size_t start = 0;
  while (true) {
    const size_t tab = text.find('\t', start);
    if (tab == std::string::npos) {
      parts.push_back(text.substr(start));
      return parts;
    }
    parts.push_back(text.substr(start, tab - start));
    start = tab + 1;
  }
}

} // namespace

std::optional<double> parsepercent(const std::string& line) {
  const size_t idx = line.find('%');
  if (idx == std::string::npos) {
    return std::nullopt;
  }
  const std::string before = jstrim(line.substr(0, idx));
  size_t start = before.size();
  while (start > 0 && !asciispace(before[start - 1])) {
    --start;
  }
  const nlohmann::json token = before.substr(start);
  const double pct = jsnumber(&token);
  if (!std::isfinite(pct)) {
    return std::nullopt;
  }
  return pct;
}

std::string parseeta(const std::string& line) {
  const size_t pos = line.find("ETA ");
  if (pos == std::string::npos) {
    return std::string();
  }
  return jstrim(line.substr(pos + 4));
}

std::string ytdlpprogressstatus(const std::string& line) {
  if (contains(line, "[download]")) {
    return "downloading";
  }
  if (contains(line, "ffmpeg") || contains(line, "Merger") ||
      contains(line, "ExtractAudio") || contains(line, "Post-process")) {
    return "processing";
  }
  return "downloading";
}

std::string ytdlplogphase(const std::string& line) {
  const std::string lower = jsasciilower(line);
  for (const char* marker :
       {"extracting url", "extracting cookies", "downloading webpage",
        "downloading tv", "downloading player", "downloading ios",
        "downloading android", "downloading m3u8", "downloading api",
        "downloading signature", "downloading initial", "[info]"}) {
    if (contains(lower, marker)) {
      return "extracting";
    }
  }
  for (const char* marker : {"merger", "ffmpeg", "extractaudio", "post-process",
                             "videoconvertor", "converting video"}) {
    if (contains(lower, marker)) {
      return "processing";
    }
  }
  return std::string();
}

std::string ytdlplogdetail(const std::string& line) {
  const std::string trimmed = jstrim(line);
  const size_t idx = trimmed.rfind(':');
  if (idx != std::string::npos) {
    const std::string tail = jstrim(trimmed.substr(idx + 1));
    if (!tail.empty()) {
      return jsslice(tail, 56);
    }
  }
  return jsslice(trimmed, 56);
}

std::string formatytdlperror(const std::vector<std::string>& errlines,
                             int code) {
  std::string joined;
  for (size_t i = 0; i < errlines.size(); ++i) {
    if (i) {
      joined += '\n';
    }
    joined += errlines[i];
  }
  joined = jsasciilower(joined);
  if (contains(joined, "match filter") ||
      contains(joined, "does not pass filter") ||
      (contains(joined, "skipping") && contains(joined, "duration"))) {
    const double mins = std::round(MQ_MAX_DURATION_SEC / 60);
    return "media duration unknown or longer than " + jsnumbertostring(mins) +
           " minutes (rejected)";
  }
  std::vector<std::string> picked;
  for (const std::string& line : errlines) {
    if (contains(line, "WARNING: --paths is ignored")) {
      continue;
    }
    const std::string lower = jsasciilower(line);
    if (contains(line, "ERROR:") || contains(line, "WARNING:") ||
        contains(lower, "[jsc") || contains(lower, "ejs") ||
        contains(lower, "deno") || contains(lower, "403")) {
      picked.push_back(line);
    }
  }
  if (picked.empty()) {
    for (auto it = errlines.rbegin(); it != errlines.rend(); ++it) {
      if (!jstrim(*it).empty()) {
        picked.push_back(*it);
        break;
      }
    }
  }
  if (picked.empty()) {
    return "yt-dlp exited with status " + std::to_string(code);
  }
  std::string out;
  for (size_t i = 0; i < picked.size(); ++i) {
    if (i) {
      out += " | ";
    }
    out += picked[i];
  }
  return out;
}

std::string captureytdlpoutpath(const std::string& current,
                                const std::string& line) {
  const std::string trimmed = jstrim(line);
  if (trimmed.empty() || trimmed[0] == '[') {
    return current;
  }
  if (contains(trimmed, "/") || contains(trimmed, "\\")) {
    return trimmed;
  }
  return current;
}

YtdlpMeta captureytdlpmeta(const YtdlpMeta& current, const std::string& line) {
  const std::string trimmed = jstrim(line);
  if (trimmed.empty() || trimmed[0] == '[') {
    return current;
  }
  if (contains(trimmed, "/") || contains(trimmed, "\\")) {
    return current;
  }
  if (!contains(trimmed, "\t")) {
    if (current.title.empty()) {
      YtdlpMeta next = current;
      next.title = ytdlpmetafield(trimmed);
      return next;
    }
    return current;
  }
  const auto parts = splittabs(trimmed);
  const auto field = [&](size_t i) {
    return ytdlpmetafield(i < parts.size() ? parts[i] : std::string());
  };
  const std::string title = field(0);
  const std::string artist = field(1);
  const std::string album = field(2);
  const std::string channel = field(3);
  const std::string uploader = field(4);
  YtdlpMeta next;
  next.title = !title.empty() ? title : current.title;
  next.artist = !artist.empty() ? artist : current.artist;
  next.album = !album.empty() ? album : current.album;
  next.channel = !channel.empty()    ? channel
                 : !uploader.empty() ? uploader
                                     : current.channel;
  return next;
}

} // namespace mediapipe

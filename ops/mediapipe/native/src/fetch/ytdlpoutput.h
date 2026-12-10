#pragma once

#include <optional>
#include <string>
#include <vector>

namespace mediapipe {

struct YtdlpMeta {
  std::string title;
  std::string artist;
  std::string album;
  std::string channel;
};

std::optional<double> parsepercent(const std::string& line);
std::string parseeta(const std::string& line);
std::string ytdlpprogressstatus(const std::string& line);
// "extracting" / "processing", or empty when the line is not a phase marker.
std::string ytdlplogphase(const std::string& line);
std::string ytdlplogdetail(const std::string& line);
std::string formatytdlperror(const std::vector<std::string>& errlines,
                             int code);
std::string captureytdlpoutpath(const std::string& current,
                                const std::string& line);
YtdlpMeta captureytdlpmeta(const YtdlpMeta& current, const std::string& line);

} // namespace mediapipe

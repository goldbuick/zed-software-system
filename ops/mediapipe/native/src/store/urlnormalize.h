#pragma once

#include <string>
#include <vector>

namespace mediapipe {

struct MqPlaylistFlatEntry {
  std::string id;
  std::string url;
  std::string title;
  double durationsec = 0;
};

struct MqProbeBatchLine {
  std::string id;
  std::string url;
  std::string title;
  double durationsec = 0;
  double width = 0;
  double height = 0;
  double vbrkbps = 0;
};

// String.prototype.trim: ECMAScript WhiteSpace + LineTerminator over UTF-8.
std::string jstrim(const std::string& value);

bool mqismusicyoutubeurl(const std::string& raw);
bool mqurlwantscookies(const std::string& raw);
bool mqurlhasdiscretemediaid(const std::string& raw);
bool mqurlisplaylistcontainer(const std::string& raw);
std::string mqplaylistentryurl(const std::string& webpageurl,
                               const std::string& urlfield,
                               const std::string& id,
                               const std::string& playlisturl);
std::vector<MqPlaylistFlatEntry>
mqparseplaylistflatstdout(const std::string& stdouttext,
                          const std::string& playlisturl);
std::string mqqueuenormalizeurl(const std::string& raw);
std::vector<MqProbeBatchLine>
mqparseprobebatchstdout(const std::string& stdouttext);

} // namespace mediapipe

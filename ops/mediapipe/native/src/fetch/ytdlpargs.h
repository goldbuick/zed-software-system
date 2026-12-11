#pragma once

#include <string>
#include <vector>

namespace mediapipe {

struct YtdlpFormatTry {
  std::string profile;
  std::string format;
  std::string soundcloudformats;
  std::string label;
};

struct YtdlpCtx {
  std::string ytdlp;
  std::string jspath;
  std::string ytdlphome;
  std::string ffdir;
  std::string cachedir;
  int attempt = 1;
  std::string cookiesbrowser;
  // Netscape jar from one browser read. When set, yt-dlp does not open the
  // browser cookie database.
  std::string cookiesfile;
  std::string url;
  bool allowlong = false;
};

const std::string& ytdlpformat();
const std::vector<YtdlpFormatTry>& ytdlpformattries();
std::vector<YtdlpFormatTry> ytdlpformattriesforurl(const std::string& url,
                                                   bool audioonly);

bool isstaticframevideo(double width, double height, double vbrkbps);
bool ismqmediafile(const std::string& name);
bool ismqartworkfile(const std::string& name);

std::vector<std::string> buildytdlpargs(const YtdlpCtx& ctx,
                                        const YtdlpFormatTry& formattry);
std::vector<std::string> buildytdlpprobeargs(const YtdlpCtx& ctx);
std::vector<std::string> buildytdlpprobebatchargs(const YtdlpCtx& ctx,
                                                  double count);
std::vector<std::string> buildytdlpplaylistargs(const YtdlpCtx& ctx);
// One short yt-dlp run: read the browser jar and write it to dest.
std::vector<std::string> buildytdlpcookieexportargs(const std::string& jspath,
                                                    const std::string& browser,
                                                    const std::string& dest);
// Primes yt-dlp's EJS / player cache with a known public video.
std::vector<std::string> buildytdlpwarmargs(const std::string& jspath);

double probebatchtimeoutms(double count);
// Pass -1 for a null exit code (killed by signal), matching `code ?? -1`.
std::string probeerrormessage(const std::string& stderrtext, int code);

} // namespace mediapipe

#include "store/urlnormalize.h"

#include <algorithm>
#include <cmath>
#include <optional>
#include <string_view>

#include <ada.h>
#include <nlohmann/json.hpp>

#include "store/jsvalue.h"

namespace mediapipe {

namespace {

using URL = ada::url_aggregator;

// Byte length of the ECMAScript whitespace sequence at text[pos], else 0.
size_t jswhitespaceat(const std::string& text, size_t pos) {
  const auto at = [&](size_t i) -> unsigned char {
    return i < text.size() ? static_cast<unsigned char>(text[i]) : 0;
  };
  const unsigned char b0 = at(pos);
  if ((b0 >= 0x09 && b0 <= 0x0d) || b0 == 0x20) {
    return 1;
  }
  const unsigned char b1 = at(pos + 1);
  const unsigned char b2 = at(pos + 2);
  if (b0 == 0xc2 && b1 == 0xa0) {
    return 2;
  }
  if (b0 == 0xe1 && b1 == 0x9a && b2 == 0x80) {
    return 3;
  }
  if (b0 == 0xe2 && b1 == 0x80 &&
      ((b2 >= 0x80 && b2 <= 0x8a) || b2 == 0xa8 || b2 == 0xa9 || b2 == 0xaf)) {
    return 3;
  }
  if (b0 == 0xe2 && b1 == 0x81 && b2 == 0x9f) {
    return 3;
  }
  if (b0 == 0xe3 && b1 == 0x80 && b2 == 0x80) {
    return 3;
  }
  if (b0 == 0xef && b1 == 0xbb && b2 == 0xbf) {
    return 3;
  }
  return 0;
}

std::string asciilower(std::string value) {
  for (char& ch : value) {
    if (ch >= 'A' && ch <= 'Z') {
      ch = static_cast<char>(ch - 'A' + 'a');
    }
  }
  return value;
}

// JS: value.trim().replace(/\s+/g, ' ')
std::string collapsewhitespace(const std::string& value) {
  const std::string trimmed = jstrim(value);
  std::string out;
  size_t pos = 0;
  bool inspace = false;
  while (pos < trimmed.size()) {
    const size_t ws = jswhitespaceat(trimmed, pos);
    if (ws) {
      if (!inspace) {
        out += ' ';
        inspace = true;
      }
      pos += ws;
      continue;
    }
    inspace = false;
    out += trimmed[pos];
    ++pos;
  }
  return out;
}

bool ishttpurl(const std::string& value) {
  const std::string lower = asciilower(value.substr(0, 8));
  return lower.rfind("http://", 0) == 0 || lower.rfind("https://", 0) == 0;
}

bool isusableflatfield(const std::string& value) {
  const std::string trimmed = jstrim(value);
  if (trimmed.empty()) {
    return false;
  }
  const std::string lower = asciilower(trimmed);
  return lower != "na" && lower != "null" && lower != "none";
}

bool istrackingparam(const std::string& key) {
  const std::string lower = asciilower(key);
  if (lower == "fbclid" || lower == "gclid" || lower == "si" ||
      lower == "feature") {
    return true;
  }
  return lower.rfind("utm_", 0) == 0;
}

bool endswith(const std::string& value, const std::string& suffix) {
  return value.size() >= suffix.size() &&
         value.compare(value.size() - suffix.size(), suffix.size(), suffix) ==
             0;
}

bool isyoutubehost(const std::string& host) {
  return host == "youtu.be" || host == "youtube.com" ||
         host == "www.youtube.com" || host == "m.youtube.com" ||
         host == "music.youtube.com" || endswith(host, ".youtube.com");
}

bool issoundcloudhost(const std::string& host) {
  return host == "soundcloud.com" || endswith(host, ".soundcloud.com");
}

std::optional<URL> parseurl(const std::string& raw) {
  auto parsed = ada::parse<URL>(raw);
  if (!parsed) {
    return std::nullopt;
  }
  return *parsed;
}

std::string hostof(const URL& url) {
  return asciilower(std::string(url.get_hostname()));
}

// JS: pathname.replace(/\/+$/, '')
std::string striptrailingslashes(std::string path) {
  while (!path.empty() && path.back() == '/') {
    path.pop_back();
  }
  return path;
}

// JS: searchParams.get(key) || ''
std::string searchparam(const URL& url, const std::string& key) {
  ada::url_search_params params(url.get_search());
  const auto value = params.get(key);
  return value ? std::string(*value) : std::string();
}

std::string youtubeidfromurl(const URL& url) {
  const std::string host = hostof(url);
  const std::string path(url.get_pathname());
  if (host == "youtu.be") {
    const std::string rest = path.rfind('/', 0) == 0 ? path.substr(1) : path;
    return rest.substr(0, rest.find('/'));
  }
  if (isyoutubehost(host)) {
    const std::string v = searchparam(url, "v");
    if (!v.empty()) {
      return v;
    }
    const std::string prefix = "/shorts/";
    if (path.rfind(prefix, 0) == 0) {
      return path.substr(prefix.size(),
                         path.find('/', prefix.size()) - prefix.size());
    }
  }
  return std::string();
}

bool isvideoidtoken(const std::string& value) {
  if (value.size() < 6) {
    return false;
  }
  return std::all_of(value.begin(), value.end(), [](char ch) {
    return (ch >= 'a' && ch <= 'z') || (ch >= 'A' && ch <= 'Z') ||
           (ch >= '0' && ch <= '9') || ch == '_' || ch == '-';
  });
}

// JS: text.split(/\r?\n/)
std::vector<std::string> splitlines(const std::string& text) {
  std::vector<std::string> lines;
  size_t start = 0;
  while (true) {
    const size_t nl = text.find('\n', start);
    if (nl == std::string::npos) {
      lines.push_back(text.substr(start));
      return lines;
    }
    size_t end = nl;
    if (end > start && text[end - 1] == '\r') {
      --end;
    }
    lines.push_back(text.substr(start, end - start));
    start = nl + 1;
  }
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

std::string partat(const std::vector<std::string>& parts, size_t index) {
  return index < parts.size() ? parts[index] : std::string();
}

double numberfromstring(const std::string& raw) {
  const nlohmann::json value = raw;
  return jsnumber(&value);
}

double finiteorzero(double value) { return std::isfinite(value) ? value : 0; }

double flatnumber(const std::string& raw) {
  if (!isusableflatfield(raw)) {
    return 0;
  }
  return finiteorzero(numberfromstring(raw));
}

} // namespace

std::string jstrim(const std::string& value) {
  size_t start = 0;
  while (start < value.size()) {
    const size_t ws = jswhitespaceat(value, start);
    if (!ws) {
      break;
    }
    start += ws;
  }
  size_t end = start;
  size_t pos = start;
  while (pos < value.size()) {
    const size_t ws = jswhitespaceat(value, pos);
    if (ws) {
      pos += ws;
      continue;
    }
    ++pos;
    end = pos;
  }
  return value.substr(start, end - start);
}

bool mqismusicyoutubeurl(const std::string& raw) {
  const auto url = parseurl(jstrim(raw));
  if (!url) {
    return false;
  }
  const std::string host = hostof(*url);
  return host == "music.youtube.com" || endswith(host, ".music.youtube.com");
}

bool mqurlwantscookies(const std::string& raw) {
  const auto url = parseurl(jstrim(raw));
  return url && isyoutubehost(hostof(*url));
}

bool mqurlhasdiscretemediaid(const std::string& raw) {
  const auto url = parseurl(jstrim(raw));
  if (!url) {
    return false;
  }
  if (!youtubeidfromurl(*url).empty()) {
    return true;
  }
  if (issoundcloudhost(hostof(*url))) {
    const std::string path =
        striptrailingslashes(std::string(url->get_pathname()));
    if (path.find("/sets/") != std::string::npos) {
      return false;
    }
    size_t segments = 0;
    size_t start = 0;
    while (start <= path.size()) {
      const size_t slash = path.find('/', start);
      const size_t end = slash == std::string::npos ? path.size() : slash;
      if (end > start) {
        ++segments;
      }
      if (slash == std::string::npos) {
        break;
      }
      start = slash + 1;
    }
    return segments >= 2;
  }
  return false;
}

bool mqurlisplaylistcontainer(const std::string& raw) {
  const std::string trimmed = jstrim(raw);
  if (trimmed.empty()) {
    return false;
  }
  if (mqurlhasdiscretemediaid(trimmed)) {
    return false;
  }
  const auto url = parseurl(trimmed);
  if (!url) {
    return false;
  }
  const std::string host = hostof(*url);
  std::string path = striptrailingslashes(std::string(url->get_pathname()));
  if (path.empty()) {
    path = "/";
  }
  if (isyoutubehost(host)) {
    const bool haslist = !searchparam(*url, "list").empty();
    if (path.find("/playlist") != std::string::npos && haslist) {
      return true;
    }
    return haslist && searchparam(*url, "v").empty();
  }
  if (issoundcloudhost(host)) {
    return path.find("/sets/") != std::string::npos;
  }
  return false;
}

std::string mqplaylistentryurl(const std::string& webpageurl,
                               const std::string& urlfield,
                               const std::string& id,
                               const std::string& playlisturl) {
  for (const std::string* candidate : {&webpageurl, &urlfield}) {
    if (isusableflatfield(*candidate) && ishttpurl(*candidate)) {
      return jstrim(*candidate);
    }
  }
  const std::string videoid = isusableflatfield(id) ? jstrim(id) : "";
  if (!isvideoidtoken(videoid)) {
    return std::string();
  }
  const auto playlist = parseurl(jstrim(playlisturl));
  if (playlist && isyoutubehost(hostof(*playlist))) {
    return "https://www.youtube.com/watch?v=" + videoid;
  }
  if (ishttpurl(urlfield)) {
    return jstrim(urlfield);
  }
  return std::string();
}

std::vector<MqPlaylistFlatEntry>
mqparseplaylistflatstdout(const std::string& stdouttext,
                          const std::string& playlisturl) {
  std::vector<MqPlaylistFlatEntry> out;
  for (const std::string& line : splitlines(stdouttext)) {
    const std::string trimmed = jstrim(line);
    if (trimmed.empty()) {
      continue;
    }
    const auto parts = splittabs(trimmed);
    const std::string id = partat(parts, 2);
    const std::string title = partat(parts, 3);
    const std::string url =
        mqplaylistentryurl(partat(parts, 0), partat(parts, 1), id, playlisturl);
    if (url.empty()) {
      continue;
    }
    MqPlaylistFlatEntry entry;
    entry.id = isusableflatfield(id) ? jstrim(id) : "";
    entry.url = url;
    entry.title = isusableflatfield(title) ? jstrim(title) : "";
    entry.durationsec = finiteorzero(numberfromstring(partat(parts, 4)));
    out.push_back(entry);
  }
  return out;
}

std::string mqqueuenormalizeurl(const std::string& raw) {
  const std::string trimmed = jstrim(raw);
  if (trimmed.empty()) {
    return std::string();
  }
  const auto url = parseurl(trimmed);
  if (!url) {
    // ASCII-only lowercase; JS toLowerCase also folds non-ASCII letters.
    return asciilower(collapsewhitespace(trimmed));
  }
  const std::string youtubeid = youtubeidfromurl(*url);
  if (!youtubeid.empty()) {
    return "youtube:" + youtubeid;
  }
  const std::string host = hostof(*url);
  ada::url_search_params params(url->get_search());
  std::vector<std::string> keys;
  for (const auto& pair : params) {
    if (!istrackingparam(pair.first)) {
      keys.push_back(pair.first);
    }
  }
  std::sort(keys.begin(), keys.end());
  std::string query;
  for (const std::string& key : keys) {
    if (!query.empty()) {
      query += '&';
    }
    const auto value = params.get(key);
    query += key + "=" + (value ? std::string(*value) : std::string());
  }
  std::string path = striptrailingslashes(std::string(url->get_pathname()));
  if (path.empty()) {
    path = "/";
  }
  return std::string(url->get_protocol()) + "//" + host + path +
         (query.empty() ? "" : "?" + query);
}

std::vector<MqProbeBatchLine>
mqparseprobebatchstdout(const std::string& stdouttext) {
  std::vector<MqProbeBatchLine> out;
  for (const std::string& line : splitlines(stdouttext)) {
    const std::string trimmed = jstrim(line);
    if (trimmed.empty()) {
      continue;
    }
    const auto parts = splittabs(trimmed);
    const std::string rawid = partat(parts, 0);
    const std::string id = isusableflatfield(rawid) ? jstrim(rawid) : "";
    const std::string urlfield = partat(parts, 1);
    const std::string url = ishttpurl(urlfield) ? jstrim(urlfield) : "";
    if (id.empty() && url.empty()) {
      continue;
    }
    const std::string title = partat(parts, 2);
    MqProbeBatchLine entry;
    entry.id = id;
    entry.url = url;
    entry.title = isusableflatfield(title) ? jstrim(title) : "";
    entry.durationsec = finiteorzero(numberfromstring(partat(parts, 3)));
    entry.width = flatnumber(partat(parts, 4));
    entry.height = flatnumber(partat(parts, 5));
    entry.vbrkbps = flatnumber(partat(parts, 6));
    out.push_back(entry);
  }
  return out;
}

} // namespace mediapipe

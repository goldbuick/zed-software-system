#pragma once

#include <string>

namespace mediapipe {

struct PeerId {
  std::string seed;
  std::string peerid;
};

// Bit-exact port of peerid.ts createinfohash (Alea over UTF-16 code units).
std::string createinfohash(const std::string& utf8source);

std::string readmpnetid(const std::string& filepath);
bool writempnetid(const std::string& filepath, const std::string& seed);

std::string withmpprefix(const std::string& peerid);

// Forced id wins; else sticky seed file (created with a random UUID).
PeerId resolvemediapipepeerid(const std::string& filepath,
                              const std::string& overridepeerid);

std::string randomuuid();

} // namespace mediapipe

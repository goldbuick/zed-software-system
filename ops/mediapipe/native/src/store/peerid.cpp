#include "store/peerid.h"

#include <cmath>
#include <cstdint>
#include <cstdio>
#include <filesystem>
#include <fstream>
#include <random>
#include <sstream>
#include <stdexcept>

#include "paths.h"

namespace mediapipe {

namespace {

const int PEER_ID_LENGTH = 20;
const char* const HEX_CHARS =
    "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
const double TWO_POW_32 = 4294967296.0;
const double ALEA_NORM = 2.3283064365386963e-10;
const char* const MP_PEER_PREFIX = "mp_";

// ECMAScript ToUint32 (`x >>> 0`).
uint32_t touint32(double value) {
  if (!std::isfinite(value)) {
    return 0;
  }
  double t = std::trunc(value);
  t = std::fmod(t, TWO_POW_32);
  if (t < 0) {
    t += TWO_POW_32;
  }
  return static_cast<uint32_t>(t);
}

// ECMAScript ToInt32 (`x | 0`).
int32_t toint32(double value) {
  const uint32_t u = touint32(value);
  return u >= 0x80000000u ? static_cast<int32_t>(u - 0x100000000ll)
                          : static_cast<int32_t>(u);
}

std::u16string utf8toutf16(const std::string& text) {
  std::u16string out;
  size_t i = 0;
  while (i < text.size()) {
    const unsigned char c = static_cast<unsigned char>(text[i]);
    uint32_t cp = 0;
    size_t extra = 0;
    if (c < 0x80) {
      cp = c;
    } else if ((c & 0xE0) == 0xC0) {
      cp = c & 0x1F;
      extra = 1;
    } else if ((c & 0xF0) == 0xE0) {
      cp = c & 0x0F;
      extra = 2;
    } else if ((c & 0xF8) == 0xF0) {
      cp = c & 0x07;
      extra = 3;
    } else {
      cp = 0xFFFD;
    }
    if (i + extra >= text.size()) {
      cp = 0xFFFD;
      extra = text.size() - i - 1;
    } else {
      for (size_t k = 1; k <= extra; ++k) {
        cp = (cp << 6) | (static_cast<unsigned char>(text[i + k]) & 0x3F);
      }
    }
    i += extra + 1;
    if (cp >= 0x10000) {
      cp -= 0x10000;
      out.push_back(static_cast<char16_t>(0xD800 + (cp >> 10)));
      out.push_back(static_cast<char16_t>(0xDC00 + (cp & 0x3FF)));
    } else {
      out.push_back(static_cast<char16_t>(cp));
    }
  }
  return out;
}

class Mash {
public:
  double operator()(const std::u16string& data) {
    for (char16_t unit : data) {
      n += static_cast<double>(unit);
      double h = 0.02519603282416938 * n;
      n = static_cast<double>(touint32(h));
      h -= n;
      h *= n;
      n = static_cast<double>(touint32(h));
      h -= n;
      n += h * TWO_POW_32;
    }
    return static_cast<double>(touint32(n)) * ALEA_NORM;
  }

private:
  double n = static_cast<double>(0xefc8249du);
};

class Alea {
public:
  explicit Alea(const std::u16string& seed) {
    Mash mash;
    const std::u16string space = u" ";
    s0 = mash(space);
    s1 = mash(space);
    s2 = mash(space);
    s0 -= mash(seed);
    if (s0 < 0) {
      s0 += 1;
    }
    s1 -= mash(seed);
    if (s1 < 0) {
      s1 += 1;
    }
    s2 -= mash(seed);
    if (s2 < 0) {
      s2 += 1;
    }
  }

  double next() {
    const double t = 2091639 * s0 + c * ALEA_NORM;
    s0 = s1;
    s1 = s2;
    c = static_cast<double>(toint32(t));
    s2 = t - c;
    return s2;
  }

private:
  double s0 = 0;
  double s1 = 0;
  double s2 = 0;
  double c = 1;
};

} // namespace

std::string createinfohash(const std::string& utf8source) {
  Alea rng(utf8toutf16(utf8source));
  std::string out;
  out.reserve(PEER_ID_LENGTH);
  const double count = 62;
  for (int i = 0; i < PEER_ID_LENGTH; ++i) {
    out.push_back(HEX_CHARS[static_cast<int>(std::floor(rng.next() * count))]);
  }
  return out;
}

std::string readmpnetid(const std::string& filepath) {
  std::ifstream in(filepath, std::ios::binary);
  if (!in) {
    return "";
  }
  std::stringstream buf;
  buf << in.rdbuf();
  return trim(buf.str());
}

bool writempnetid(const std::string& filepath, const std::string& seed) {
  const std::string trimmed = trim(seed);
  if (trimmed.empty()) {
    return false;
  }
  const std::filesystem::path p(filepath);
  if (p.has_parent_path()) {
    std::filesystem::create_directories(p.parent_path());
  }
  std::ofstream out(filepath, std::ios::binary | std::ios::trunc);
  if (!out) {
    throw std::runtime_error("cannot write mp-netid: " + filepath);
  }
  out << trimmed;
  return true;
}

std::string withmpprefix(const std::string& peerid) {
  const std::string trimmed = trim(peerid);
  if (trimmed.empty()) {
    return trimmed;
  }
  std::string lower = trimmed.substr(0, 3);
  for (char& ch : lower) {
    if (ch >= 'A' && ch <= 'Z') {
      ch = static_cast<char>(ch - 'A' + 'a');
    }
  }
  if (lower == MP_PEER_PREFIX) {
    return trimmed;
  }
  return MP_PEER_PREFIX + trimmed;
}

std::string randomuuid() {
  std::random_device rd;
  std::mt19937_64 gen((static_cast<uint64_t>(rd()) << 32) ^ rd());
  std::uniform_int_distribution<int> dist(0, 255);
  unsigned char bytes[16];
  for (unsigned char& b : bytes) {
    b = static_cast<unsigned char>(dist(gen));
  }
  bytes[6] = static_cast<unsigned char>((bytes[6] & 0x0F) | 0x40);
  bytes[8] = static_cast<unsigned char>((bytes[8] & 0x3F) | 0x80);
  char out[37];
  std::snprintf(out, sizeof(out),
                "%02x%02x%02x%02x-%02x%02x-%02x%02x-%02x%02x-%02x%02x%02x%02x%"
                "02x%02x",
                bytes[0], bytes[1], bytes[2], bytes[3], bytes[4], bytes[5],
                bytes[6], bytes[7], bytes[8], bytes[9], bytes[10], bytes[11],
                bytes[12], bytes[13], bytes[14], bytes[15]);
  return out;
}

PeerId resolvemediapipepeerid(const std::string& filepath,
                              const std::string& overridepeerid) {
  const std::string forced = trim(overridepeerid);
  if (!forced.empty()) {
    return PeerId{"", withmpprefix(forced)};
  }
  std::string seed = readmpnetid(filepath);
  if (seed.empty()) {
    seed = randomuuid();
    writempnetid(filepath, seed);
  }
  return PeerId{seed, withmpprefix(createinfohash(seed))};
}

} // namespace mediapipe

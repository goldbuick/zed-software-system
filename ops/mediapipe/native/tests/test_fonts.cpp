#include <cstdint>
#include <filesystem>
#include <fstream>
#include <iterator>
#include <stdexcept>
#include <string>
#include <vector>

#include <doctest/doctest.h>

namespace {

std::vector<uint8_t> readfile(const std::filesystem::path& path) {
  std::ifstream file(path, std::ios::binary);
  if (!file) {
    throw std::runtime_error("missing font: " + path.string());
  }
  return std::vector<uint8_t>((std::istreambuf_iterator<char>(file)),
                              std::istreambuf_iterator<char>());
}

uint16_t be16(const std::vector<uint8_t>& data, size_t at) {
  if (at + 2 > data.size()) {
    throw std::runtime_error("font table truncated");
  }
  return uint16_t((data[at] << 8) | data[at + 1]);
}

uint32_t be32(const std::vector<uint8_t>& data, size_t at) {
  return (uint32_t(be16(data, at)) << 16) | be16(data, at + 2);
}

bool cmaphas(const std::vector<uint8_t>& data, uint32_t codepoint) {
  const uint16_t tables = be16(data, 4);
  size_t cmap = 0;
  for (uint16_t i = 0; i < tables; ++i) {
    const size_t record = 12 + size_t(i) * 16;
    const std::string tag(data.begin() + std::ptrdiff_t(record),
                          data.begin() + std::ptrdiff_t(record + 4));
    if (tag == "cmap") {
      cmap = be32(data, record + 8);
      break;
    }
  }
  if (!cmap) {
    return false;
  }
  const uint16_t ntables = be16(data, cmap + 2);
  for (uint16_t i = 0; i < ntables; ++i) {
    const size_t sub = cmap + be32(data, cmap + 8 + size_t(i) * 8);
    const uint16_t fmt = be16(data, sub);
    if (fmt == 4 && codepoint <= 0xffff) {
      const uint16_t segcount = be16(data, sub + 6) / 2;
      for (uint16_t s = 0; s < segcount; ++s) {
        const uint16_t end = be16(data, sub + 14 + size_t(s) * 2);
        const uint16_t start =
            be16(data, sub + 16 + size_t(segcount) * 2 + size_t(s) * 2);
        if (codepoint >= start && codepoint <= end && end != 0xffff) {
          return true;
        }
      }
    } else if (fmt == 12) {
      const uint32_t ngroups = be32(data, sub + 12);
      for (uint32_t g = 0; g < ngroups; ++g) {
        const size_t row = sub + 16 + size_t(g) * 12;
        const uint32_t start = be32(data, row);
        const uint32_t end = be32(data, row + 4);
        if (codepoint >= start && codepoint <= end) {
          return true;
        }
      }
    }
  }
  return false;
}

} // namespace

TEST_CASE("HUD fallback fonts cover missing EGA unicode") {
  const std::filesystem::path dir = MEDIAPIPE_FONTS_DIR;
  const auto ega = readfile(dir / "IBMEGA8x14.ttf");
  const auto sans = readfile(dir / "NotoSans-Regular.ttf");
  const auto jp = readfile(dir / "NotoSansJP-Regular.otf");
  const auto sc = readfile(dir / "NotoSansSC-Regular.otf");
  const auto kr = readfile(dir / "NotoSansKR-Regular.otf");

  CHECK(cmaphas(ega, 'A'));
  CHECK_FALSE(cmaphas(ega, 0x2019));
  CHECK_FALSE(cmaphas(ega, 0x3042));
  CHECK_FALSE(cmaphas(ega, 0x4E2D));
  CHECK_FALSE(cmaphas(ega, 0xAC00));

  CHECK(cmaphas(sans, 0x00C0));
  CHECK(cmaphas(sans, 0x2013));
  CHECK(cmaphas(sans, 0x2019));
  CHECK(cmaphas(sans, 0x2026));
  CHECK(cmaphas(jp, 0x3042));
  CHECK(cmaphas(sc, 0x4E2D));
  CHECK(cmaphas(kr, 0xAC00));
}

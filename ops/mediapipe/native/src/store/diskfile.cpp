#include "store/diskfile.h"

#include <filesystem>
#include <fstream>
#include <sstream>
#include <stdexcept>

namespace mediapipe {

bool readtextfile(const std::string& filepath, std::string& out) {
  std::error_code ec;
  if (!std::filesystem::exists(filepath, ec)) {
    if (ec) {
      throw std::runtime_error("cannot stat " + filepath + ": " + ec.message());
    }
    return false;
  }
  std::ifstream in(filepath, std::ios::binary);
  if (!in) {
    throw std::runtime_error("cannot read " + filepath);
  }
  std::stringstream buf;
  buf << in.rdbuf();
  out = buf.str();
  return true;
}

void writetextfile(const std::string& filepath, const std::string& text) {
  const std::filesystem::path p(filepath);
  if (p.has_parent_path()) {
    std::filesystem::create_directories(p.parent_path());
  }
  std::ofstream out(filepath, std::ios::binary | std::ios::trunc);
  if (!out) {
    throw std::runtime_error("cannot write " + filepath);
  }
  out << text;
  if (!out) {
    throw std::runtime_error("write failed " + filepath);
  }
}

} // namespace mediapipe

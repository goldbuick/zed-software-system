#pragma once

#include <cstddef>
#include <cstdint>
#include <vector>

#include <nlohmann/json.hpp>

namespace mediapipe {

// peerjs-js-binarypack 2.x wire format (not msgpack: 0xa0 = raw, 0xb0 = str).
// ordered_json keeps JS object key order; raw bytes are json::binary.
using BpValue = nlohmann::ordered_json;
using BpBytes = std::vector<uint8_t>;

BpBytes bppack(const BpValue& value);

// Throws std::runtime_error on truncated, oversized, or too-deep input.
BpValue bpunpack(const uint8_t* data, size_t length);
inline BpValue bpunpack(const BpBytes& data) {
  return bpunpack(data.data(), data.size());
}

} // namespace mediapipe

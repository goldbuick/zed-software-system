#include "peer/chunker.h"

#include <stdexcept>

namespace mediapipe {

namespace {

uint64_t requirecount(const BpValue& envelope, const char* key) {
  const auto it = envelope.find(key);
  if (it == envelope.end() || !it->is_number_unsigned()) {
    if (it != envelope.end() && it->is_number_integer() &&
        it->get<int64_t>() >= 0) {
      return static_cast<uint64_t>(it->get<int64_t>());
    }
    throw std::runtime_error(std::string("peer chunk missing ") + key);
  }
  return it->get<uint64_t>();
}

} // namespace

std::vector<BpBytes> PeerFramer::frame(const BpValue& value) {
  BpBytes blob = bppack(value);
  if (blob.size() <= PEER_CHUNKED_MTU) {
    return {std::move(blob)};
  }
  const size_t total = (blob.size() + PEER_CHUNKED_MTU - 1) / PEER_CHUNKED_MTU;
  std::vector<BpBytes> out;
  out.reserve(total);
  for (size_t n = 0, start = 0; start < blob.size(); ++n) {
    const size_t end = std::min(blob.size(), start + PEER_CHUNKED_MTU);
    BpValue envelope = BpValue::object();
    envelope["__peerData"] = datacount;
    envelope["n"] = n;
    envelope["data"] = BpValue::binary(
        std::vector<uint8_t>(blob.begin() + static_cast<std::ptrdiff_t>(start),
                             blob.begin() + static_cast<std::ptrdiff_t>(end)));
    envelope["total"] = total;
    out.push_back(bppack(envelope));
    start = end;
  }
  ++datacount;
  return out;
}

PeerReceived PeerReassembler::feed(const uint8_t* data, size_t length) {
  BpValue value = bpunpack(data, length);
  if (value.is_object()) {
    const auto peerdata = value.find("__peerData");
    if (peerdata != value.end() && !peerdata->is_null() &&
        !(peerdata->is_boolean() && !peerdata->get<bool>()) &&
        !(peerdata->is_number() && peerdata->get<double>() == 0)) {
      if (peerdata->is_object()) {
        const auto type = peerdata->find("type");
        if (type != peerdata->end() && *type == "close") {
          return PeerReceived{true, std::nullopt};
        }
      }
      return chunk(value);
    }
  }
  return PeerReceived{false, std::move(value)};
}

PeerReceived PeerReassembler::chunk(const BpValue& envelope) {
  const uint64_t id = requirecount(envelope, "__peerData");
  const uint64_t n = requirecount(envelope, "n");
  const uint64_t total = requirecount(envelope, "total");
  const auto data = envelope.find("data");
  if (data == envelope.end() || !data->is_binary()) {
    throw std::runtime_error("peer chunk missing data");
  }
  if (total == 0 || total > maxchunks || n >= total) {
    throw std::runtime_error("peer chunk index out of range");
  }
  auto it = pending.find(id);
  if (it == pending.end()) {
    if (pending.size() >= maxpending) {
      throw std::runtime_error("too many pending peer chunk sets");
    }
    it = pending.emplace(id, Pending{}).first;
    it->second.total = total;
    it->second.parts.resize(total);
  }
  Pending& set = it->second;
  if (set.total != total) {
    throw std::runtime_error("peer chunk total mismatch");
  }
  if (set.parts[n].empty()) {
    ++set.count;
  }
  set.parts[n] = data->get_binary();
  if (set.count < set.total) {
    return PeerReceived{};
  }
  BpBytes whole;
  for (const BpBytes& part : set.parts) {
    whole.insert(whole.end(), part.begin(), part.end());
  }
  pending.erase(it);
  return feed(whole);
}

BpBytes peerclosemessage() {
  BpValue close = BpValue::object();
  close["__peerData"] = {{"type", "close"}};
  return bppack(close);
}

} // namespace mediapipe

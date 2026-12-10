#include "peer/binarypack.h"

#include <cmath>
#include <cstring>
#include <stdexcept>
#include <string>

namespace mediapipe {

namespace {

const int BP_MAX_DEPTH = 64;

class Packer {
public:
  BpBytes out;

  void pack(const BpValue& value) {
    switch (value.type()) {
    case BpValue::value_t::string:
      packsized(0xb0, 0xd8, 0xd9, value.get_ref<const std::string&>().size());
      append(value.get_ref<const std::string&>());
      return;
    case BpValue::value_t::number_integer:
      packinteger(value.get<int64_t>());
      return;
    case BpValue::value_t::number_unsigned: {
      const uint64_t u = value.get<uint64_t>();
      if (u <= static_cast<uint64_t>(INT64_MAX)) {
        packinteger(static_cast<int64_t>(u));
      } else {
        out.push_back(0xcf);
        packbe(u, 8);
      }
      return;
    }
    case BpValue::value_t::number_float: {
      const double d = value.get<double>();
      // JS packs any whole-valued number as an integer.
      if (std::isfinite(d) && std::floor(d) == d && std::fabs(d) < 9.2e18) {
        packinteger(static_cast<int64_t>(d));
      } else {
        packdouble(d);
      }
      return;
    }
    case BpValue::value_t::boolean:
      out.push_back(value.get<bool>() ? 0xc3 : 0xc2);
      return;
    case BpValue::value_t::null:
    case BpValue::value_t::discarded:
      out.push_back(0xc0);
      return;
    case BpValue::value_t::binary: {
      const auto& bin = value.get_binary();
      packsized(0xa0, 0xda, 0xdb, bin.size());
      out.insert(out.end(), bin.begin(), bin.end());
      return;
    }
    case BpValue::value_t::array:
      packsized(0x90, 0xdc, 0xdd, value.size());
      for (const BpValue& item : value) {
        pack(item);
      }
      return;
    case BpValue::value_t::object:
      packsized(0x80, 0xde, 0xdf, value.size());
      for (const auto& item : value.items()) {
        packsized(0xb0, 0xd8, 0xd9, item.key().size());
        append(item.key());
        pack(item.value());
      }
      return;
    }
  }

private:
  void append(const std::string& text) {
    out.insert(out.end(), text.begin(), text.end());
  }

  void packbe(uint64_t value, int bytes) {
    for (int i = bytes - 1; i >= 0; --i) {
      out.push_back(static_cast<uint8_t>((value >> (8 * i)) & 0xff));
    }
  }

  void packsized(uint8_t fix, uint8_t code16, uint8_t code32, size_t length) {
    if (length <= 0x0f) {
      out.push_back(static_cast<uint8_t>(fix + length));
    } else if (length <= 0xffff) {
      out.push_back(code16);
      packbe(length, 2);
    } else if (length <= 0xffffffffull) {
      out.push_back(code32);
      packbe(length, 4);
    } else {
      throw std::runtime_error("BinaryPack: invalid length");
    }
  }

  void packinteger(int64_t num) {
    if (num >= -32 && num <= 0x7f) {
      out.push_back(static_cast<uint8_t>(num & 0xff));
    } else if (num >= 0 && num <= 0xff) {
      out.push_back(0xcc);
      packbe(static_cast<uint64_t>(num), 1);
    } else if (num >= -128 && num <= 0x7f) {
      out.push_back(0xd0);
      packbe(static_cast<uint64_t>(num), 1);
    } else if (num >= 0 && num <= 0xffff) {
      out.push_back(0xcd);
      packbe(static_cast<uint64_t>(num), 2);
    } else if (num >= -32768 && num <= 0x7fff) {
      out.push_back(0xd1);
      packbe(static_cast<uint64_t>(num), 2);
    } else if (num >= 0 && num <= 0xffffffffll) {
      out.push_back(0xce);
      packbe(static_cast<uint64_t>(num), 4);
    } else if (num >= INT32_MIN && num <= INT32_MAX) {
      out.push_back(0xd2);
      packbe(static_cast<uint64_t>(num), 4);
    } else {
      out.push_back(0xd3);
      packbe(static_cast<uint64_t>(num), 8);
    }
  }

  void packdouble(double num) {
    uint64_t bits = 0;
    std::memcpy(&bits, &num, sizeof(bits));
    out.push_back(0xcb);
    packbe(bits, 8);
  }
};

class Unpacker {
public:
  Unpacker(const uint8_t* data, size_t length) : data(data), length(length) {}

  BpValue unpack(int depth) {
    if (depth > BP_MAX_DEPTH) {
      throw std::runtime_error("BinaryPack: nesting too deep");
    }
    const uint8_t type = readbyte();
    if (type < 0x80) {
      return type;
    }
    if (type >= 0xe0) {
      return static_cast<int>(type) - 0x100;
    }
    if (type >= 0xa0 && type <= 0xaf) {
      return raw(type - 0xa0);
    }
    if (type >= 0xb0 && type <= 0xbf) {
      return string(type - 0xb0);
    }
    if (type >= 0x90 && type <= 0x9f) {
      return array(type - 0x90, depth);
    }
    if (type >= 0x80 && type <= 0x8f) {
      return map(type - 0x80, depth);
    }
    switch (type) {
    case 0xc0:
    case 0xc1:
    case 0xd4:
    case 0xd5:
    case 0xd6:
    case 0xd7:
      return nullptr;
    case 0xc2:
      return false;
    case 0xc3:
      return true;
    case 0xca: {
      const uint32_t bits = static_cast<uint32_t>(readbe(4));
      float f = 0;
      std::memcpy(&f, &bits, sizeof(f));
      return static_cast<double>(f);
    }
    case 0xcb: {
      const uint64_t bits = readbe(8);
      double d = 0;
      std::memcpy(&d, &bits, sizeof(d));
      return d;
    }
    case 0xcc:
      return readbe(1);
    case 0xcd:
      return readbe(2);
    case 0xce:
      return readbe(4);
    case 0xcf:
      return readbe(8);
    case 0xd0:
      return static_cast<int8_t>(readbe(1));
    case 0xd1:
      return static_cast<int16_t>(readbe(2));
    case 0xd2:
      return static_cast<int32_t>(readbe(4));
    case 0xd3:
      return static_cast<int64_t>(readbe(8));
    case 0xd8:
      return string(readbe(2));
    case 0xd9:
      return string(readbe(4));
    case 0xda:
      return raw(readbe(2));
    case 0xdb:
      return raw(readbe(4));
    case 0xdc:
      return array(readbe(2), depth);
    case 0xdd:
      return array(readbe(4), depth);
    case 0xde:
      return map(readbe(2), depth);
    case 0xdf:
      return map(readbe(4), depth);
    default:
      throw std::runtime_error("BinaryPack: unknown type byte");
    }
  }

  size_t remaining() const { return length - index; }

private:
  const uint8_t* data;
  size_t length;
  size_t index = 0;

  void need(size_t count) {
    if (count > remaining()) {
      throw std::runtime_error("BinaryPack: read index out of range");
    }
  }

  uint8_t readbyte() {
    need(1);
    return data[index++];
  }

  uint64_t readbe(int bytes) {
    need(static_cast<size_t>(bytes));
    uint64_t value = 0;
    for (int i = 0; i < bytes; ++i) {
      value = (value << 8) | data[index++];
    }
    return value;
  }

  BpValue raw(uint64_t size) {
    need(size);
    BpValue::binary_t bin(
        std::vector<uint8_t>(data + index, data + index + size));
    index += size;
    return BpValue::binary(std::move(bin));
  }

  BpValue string(uint64_t size) {
    need(size);
    std::string text(reinterpret_cast<const char*>(data + index), size);
    index += size;
    return text;
  }

  BpValue array(uint64_t size, int depth) {
    // Every element costs at least one byte; reject before allocating.
    need(size);
    BpValue out = BpValue::array();
    for (uint64_t i = 0; i < size; ++i) {
      out.push_back(unpack(depth + 1));
    }
    return out;
  }

  BpValue map(uint64_t size, int depth) {
    need(size * 2);
    BpValue out = BpValue::object();
    for (uint64_t i = 0; i < size; ++i) {
      const BpValue key = unpack(depth + 1);
      std::string name;
      if (key.is_string()) {
        name = key.get<std::string>();
      } else if (key.is_number_integer() || key.is_boolean() || key.is_null()) {
        name = key.dump();
      } else {
        throw std::runtime_error("BinaryPack: unsupported map key");
      }
      out[name] = unpack(depth + 1);
    }
    return out;
  }
};

} // namespace

BpBytes bppack(const BpValue& value) {
  Packer packer;
  packer.pack(value);
  return std::move(packer.out);
}

BpValue bpunpack(const uint8_t* data, size_t length) {
  Unpacker unpacker(data, length);
  return unpacker.unpack(0);
}

} // namespace mediapipe

#include "store/jsvalue.h"

#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <limits>

#include "paths.h"

namespace mediapipe {

namespace {

const double JS_NAN = std::numeric_limits<double>::quiet_NaN();

double stringtonumber(const std::string& raw) {
  const std::string text = trim(raw);
  if (text.empty()) {
    return 0;
  }
  if (text == "Infinity" || text == "+Infinity") {
    return std::numeric_limits<double>::infinity();
  }
  if (text == "-Infinity") {
    return -std::numeric_limits<double>::infinity();
  }
  if (text.size() > 2 && text[0] == '0') {
    const char tag = static_cast<char>(text[1] | 0x20);
    const int radix = tag == 'x' ? 16 : tag == 'o' ? 8 : tag == 'b' ? 2 : 0;
    if (radix) {
      double value = 0;
      for (size_t i = 2; i < text.size(); ++i) {
        const char ch = static_cast<char>(text[i] | 0x20);
        const int digit = (ch >= '0' && ch <= '9')   ? ch - '0'
                          : (ch >= 'a' && ch <= 'f') ? ch - 'a' + 10
                                                     : radix;
        if (digit >= radix) {
          return JS_NAN;
        }
        value = value * radix + digit;
      }
      return value;
    }
  }
  for (char ch : text) {
    const bool ok = (ch >= '0' && ch <= '9') || ch == '.' || ch == 'e' ||
                    ch == 'E' || ch == '+' || ch == '-';
    if (!ok) {
      return JS_NAN;
    }
  }
  char* end = nullptr;
  const double value = std::strtod(text.c_str(), &end);
  if (!end || *end != '\0') {
    return JS_NAN;
  }
  return value;
}

} // namespace

size_t jslength(const std::string& text) {
  size_t units = 0;
  for (size_t pos = 0; pos < text.size();) {
    const unsigned char b = static_cast<unsigned char>(text[pos]);
    const size_t len = b < 0x80 ? 1 : b < 0xe0 ? 2 : b < 0xf0 ? 3 : 4;
    units += len == 4 ? 2 : 1;
    pos += len;
  }
  return units;
}

std::string jsslice(const std::string& text, size_t units) {
  size_t counted = 0;
  for (size_t pos = 0; pos < text.size();) {
    const unsigned char b = static_cast<unsigned char>(text[pos]);
    const size_t len = b < 0x80 ? 1 : b < 0xe0 ? 2 : b < 0xf0 ? 3 : 4;
    const size_t width = len == 4 ? 2 : 1;
    if (counted + width > units) {
      return text.substr(0, pos);
    }
    counted += width;
    pos += len;
  }
  return text;
}

std::string jsasciilower(std::string value) {
  for (char& ch : value) {
    if (ch >= 'A' && ch <= 'Z') {
      ch = static_cast<char>(ch - 'A' + 'a');
    }
  }
  return value;
}

std::string jsnumbertostring(double value) {
  if (std::isnan(value)) {
    return "NaN";
  }
  if (std::isinf(value)) {
    return value < 0 ? "-Infinity" : "Infinity";
  }
  if (value == 0) {
    return "0";
  }
  if (std::fabs(value) < 1e21 && value == std::trunc(value)) {
    char buf[32];
    std::snprintf(buf, sizeof(buf), "%.0f", value);
    return buf;
  }
  for (int precision = 1; precision <= 17; ++precision) {
    char buf[40];
    std::snprintf(buf, sizeof(buf), "%.*g", precision, value);
    if (std::strtod(buf, nullptr) == value) {
      std::string out = buf;
      const size_t epos = out.find('e');
      if (epos == std::string::npos) {
        return out;
      }
      std::string mantissa = out.substr(0, epos);
      std::string exponent = out.substr(epos + 1);
      const char sign = exponent[0] == '-' ? '-' : '+';
      size_t digits = exponent.find_first_not_of("+-0");
      exponent = digits == std::string::npos ? "0" : exponent.substr(digits);
      return mantissa + "e" + sign + exponent;
    }
  }
  return std::to_string(value);
}

double jsnumber(const nlohmann::json* value) {
  if (!value) {
    return JS_NAN;
  }
  const nlohmann::json& v = *value;
  if (v.is_number()) {
    return v.get<double>();
  }
  if (v.is_boolean()) {
    return v.get<bool>() ? 1 : 0;
  }
  if (v.is_null()) {
    return 0;
  }
  if (v.is_string()) {
    return stringtonumber(v.get<std::string>());
  }
  if (v.is_array()) {
    return stringtonumber(jsstring(v));
  }
  return JS_NAN;
}

std::string jsstring(const nlohmann::json& value) {
  if (value.is_string()) {
    return value.get<std::string>();
  }
  if (value.is_boolean()) {
    return value.get<bool>() ? "true" : "false";
  }
  if (value.is_null()) {
    return "null";
  }
  if (value.is_number()) {
    return jsnumbertostring(value.get<double>());
  }
  if (value.is_array()) {
    std::string out;
    for (size_t i = 0; i < value.size(); ++i) {
      if (i > 0) {
        out += ",";
      }
      if (!value[i].is_null()) {
        out += jsstring(value[i]);
      }
    }
    return out;
  }
  return "[object Object]";
}

bool jstruthy(const nlohmann::json* value) {
  if (!value || value->is_null()) {
    return false;
  }
  if (value->is_boolean()) {
    return value->get<bool>();
  }
  if (value->is_number()) {
    const double n = value->get<double>();
    return n != 0 && !std::isnan(n);
  }
  if (value->is_string()) {
    return !value->get<std::string>().empty();
  }
  return true;
}

const nlohmann::json* jsget(const nlohmann::json& obj, const char* key) {
  if (!obj.is_object()) {
    return nullptr;
  }
  const auto it = obj.find(key);
  return it == obj.end() ? nullptr : &*it;
}

nlohmann::json jsjsonnumbers(nlohmann::json value) {
  const double MAX_SAFE = 9007199254740991.0;
  if (value.is_number_float()) {
    const double n = value.get<double>();
    if (std::isfinite(n) && std::trunc(n) == n && std::fabs(n) <= MAX_SAFE) {
      return static_cast<int64_t>(n);
    }
    return value;
  }
  if (value.is_structured()) {
    for (auto& item : value) {
      item = jsjsonnumbers(std::move(item));
    }
  }
  return value;
}

} // namespace mediapipe

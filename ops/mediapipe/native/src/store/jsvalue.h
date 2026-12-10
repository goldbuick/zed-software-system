#pragma once

#include <string>

#include <nlohmann/json.hpp>

namespace mediapipe {

// ECMAScript coercions over parsed JSON; a null pointer stands for undefined.
double jsnumber(const nlohmann::json* value);
std::string jsstring(const nlohmann::json& value);
bool jstruthy(const nlohmann::json* value);
std::string jsnumbertostring(double value);
// JSON.stringify number form: integral doubles become JSON integers (dump
// "1280", not "1280.0"); servers like Twitch v3 reject the float form.
nlohmann::json jsjsonnumbers(nlohmann::json value);

// String length in UTF-16 code units, over UTF-8 input.
size_t jslength(const std::string& text);
// text.slice(0, units) on UTF-16 units; a cut inside a surrogate pair drops
// the whole pair since UTF-8 cannot hold a lone surrogate.
std::string jsslice(const std::string& text, size_t units);
std::string jsasciilower(std::string value);

// obj[key] when obj is an object and has key, else nullptr (undefined).
const nlohmann::json* jsget(const nlohmann::json& obj, const char* key);

inline bool jsisobject(const nlohmann::json* value) {
  return value && (value->is_object() || value->is_array());
}

} // namespace mediapipe

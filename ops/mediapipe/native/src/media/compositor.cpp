#include "media/compositor.h"

#include <algorithm>
#include <cmath>
#include <cstring>
#include <filesystem>
#include <fstream>
#include <iterator>
#include <random>
#include <regex>
#include <stdexcept>

#include <glad/glad.h>

#include <nanovg.h>
#define NANOVG_GL3_IMPLEMENTATION
#include <nanovg_gl.h>

#include "media/analyser.h"
#include "media/mediatypes.h"
#include "statuslog.h"

namespace mediapipe {

namespace {

const int W = BOARDTV_WIDTH;
const int H = BOARDTV_HEIGHT;

// statushud.ts: sizes are integer multiples of the IBM EGA 8x14 cell.
const float FONT_PX = 28.0f;
const float FONT_VIZ_PX = 20.0f;
const float FONT_STATUS_PX = 24.0f;
const unsigned BG = 0x0a0a12;
const unsigned PURPLE = 0xff00aa;
const unsigned YELLOW = 0xffff55;
const unsigned RED = 0xff5555;
const float BAR_BG_ALPHA = 0.32f;
const float PROGRESS_TRACK_ALPHA = 0.82f;
const int PROGRESS_HEIGHT = 8;
const int STATUS_BAR_H = 28;
const int MARQUEE_PAD_Y = 8;
const int MARQUEE_LINE_H = 28;
const int MARQUEE_VIZ_LINE_H = 20;
const int MARQUEE_GAP_PX = 64;
const int MARQUEE_SPEED_PX = 16;
const int OUTLINE_DIRS[8][2] = {{-1, -1}, {0, -1}, {1, -1}, {-1, 0},
                                {1, 0},   {-1, 1}, {0, 1},  {1, 1}};

const int NOISE_SIZE = 256;

const char* const VHS_VERTEX = R"(#version 330 core
layout(location = 0) in vec2 position;
out vec2 vUv;
void main() {
  vUv = position * 0.5 + 0.5;
  // Pack the image top-down. glReadPixels origin is the bottom row.
  gl_Position = vec4(position.x, -position.y, 0.0, 1.0);
}
)";

// vhspass.ts fragment shader (LazarusOverlook CC0 Godot VHS port) in 330 core.
const char* const VHS_FRAGMENT = R"(#version 330 core
uniform sampler2D tDiffuse;
uniform sampler2D noiseTexture;
uniform float time;
uniform vec2 vhsResolution;
uniform float creaseNoise;
uniform float creaseOpacity;
uniform float tapeCreaseSmear;
uniform float tapeCreaseIntensity;
uniform float tapeCreaseJitter;
uniform float tapeCreaseSpeed;
uniform float tapeCreaseDiscoloration;
uniform float bottomBorderThickness;
uniform float bottomBorderJitter;
uniform float noiseIntensity;
uniform float gain;

in vec2 vUv;
out vec4 fragColor;

const int VHS_SAMPLES = 2;
const float PI = 3.14159265;

float v2random(vec2 uv) {
  return texture(noiseTexture, mod(uv, vec2(1.0))).x;
}

mat2 rotate2D(float t) {
  return mat2(vec2(cos(t), sin(t)), vec2(-sin(t), cos(t)));
}

vec3 rgb2yiq(vec3 rgb) {
  return mat3(
    vec3(0.299, 0.596, 0.211),
    vec3(0.587, -0.274, -0.523),
    vec3(0.114, -0.322, 0.312)
  ) * rgb;
}

vec3 yiq2rgb(vec3 yiq) {
  return mat3(
    vec3(1.0, 1.0, 1.0),
    vec3(0.956, -0.272, -1.106),
    vec3(0.621, -0.647, 1.703)
  ) * yiq;
}

vec3 vhxTex2D(sampler2D tex, vec2 uv, float rot) {
  vec3 yiq = vec3(0.0);
  for (int i = 0; i < VHS_SAMPLES; i++) {
    float fi = float(i);
    vec3 sampleRgb = texture(tex, uv - vec2(fi, 0.0) / vhsResolution).xyz;
    yiq += rgb2yiq(sampleRgb)
      * vec2(fi, float(VHS_SAMPLES - 1 - i)).yxx
      / float(VHS_SAMPLES - 1)
      / float(VHS_SAMPLES)
      * 2.0;
  }
  if (rot != 0.0) {
    yiq.yz *= rotate2D(rot * tapeCreaseDiscoloration);
  }
  return yiq2rgb(yiq);
}

void main() {
  vec2 uvn = vUv;
  vec3 col = vec3(0.0);

  uvn.x += (v2random(vec2(uvn.y / 10.0, time / 10.0)) - 0.5)
    / vhsResolution.x;
  uvn.x += (v2random(vec2(uvn.y, time * 10.0)) - 0.5)
    / vhsResolution.x;

  float tcPhase = smoothstep(
    0.9,
    0.96,
    sin(
      uvn.y * 8.0
        - (time * tapeCreaseSpeed
          + tapeCreaseJitter * v2random(time * vec2(0.67, 0.59)))
          * PI * 1.2
    )
  );
  float tcNoise = smoothstep(0.3, 1.0, v2random(vec2(uvn.y * 4.77, time)));
  float tc = tcPhase * tcNoise;
  uvn.x = uvn.x - tc / vhsResolution.x * 8.0 * tapeCreaseSmear;

  float snPhase = smoothstep(
    1.0 - bottomBorderThickness / vhsResolution.y,
    1.0,
    uvn.y
  );
  uvn.x += snPhase
    * (v2random(vec2(vUv.y * 100.0, time * 10.0)) - 0.5)
    / vhsResolution.x
    * bottomBorderJitter;

  col = vhxTex2D(tDiffuse, uvn, tcPhase * 0.2 + snPhase * 2.0);

  float cn = tcNoise * creaseNoise
    * (0.7 * tcPhase * tapeCreaseIntensity + 0.3);
  if (0.29 < cn) {
    vec2 V = vec2(0.0, creaseOpacity);
    vec2 uvt = (uvn + V.yx * v2random(vec2(uvn.y, time))) * vec2(0.1, 1.0);
    float n0 = v2random(uvt);
    float n1 = v2random(uvt + V.yx / vhsResolution.x);
    if (n1 < n0) {
      col = mix(col, 2.0 * V.yyy, pow(n0, 10.0));
    }
  }

  col *= 1.0 + 0.1 * smoothstep(
    0.4,
    0.6,
    v2random(vec2(0.0, 0.1 * (vUv.y + time * 0.2)) / 10.0)
  );

  col *= 1.0 - noiseIntensity * 0.5
    + noiseIntensity
      * texture(
        noiseTexture,
        mod(uvn * vec2(1.0, 1.0) + time * vec2(5.97, 4.45), vec2(1.0))
      ).xyz;
  col *= gain;
  col = clamp(col, 0.0, 1.0);

  fragColor = vec4(col, 1.0);
}
)";

NVGcolor hex(unsigned rgb, float alpha = 1.0f) {
  return nvgRGBAf(float((rgb >> 16) & 0xff) / 255.0f,
                  float((rgb >> 8) & 0xff) / 255.0f, float(rgb & 0xff) / 255.0f,
                  alpha);
}

void fillrect(NVGcontext* vg, float x, float y, float w, float h,
              NVGcolor color) {
  nvgBeginPath(vg);
  nvgRect(vg, x, y, w, h);
  nvgFillColor(vg, color);
  nvgFill(vg);
}

std::string trim(const std::string& value) {
  const auto first = value.find_first_not_of(" \t\r\n");
  if (first == std::string::npos) {
    return "";
  }
  const auto last = value.find_last_not_of(" \t\r\n");
  return value.substr(first, last - first + 1);
}

std::vector<std::string> splitbar(const std::string& detail) {
  std::vector<std::string> parts;
  size_t start = 0;
  while (true) {
    const size_t bar = detail.find('|', start);
    parts.push_back(detail.substr(start, bar - start));
    if (bar == std::string::npos) {
      break;
    }
    start = bar + 1;
  }
  return parts;
}

// JS Number(x) for the strings the helper puts in detail.
bool tonumber(const std::string& raw, double& out) {
  const std::string text = trim(raw);
  if (text.empty()) {
    out = 0;
    return true;
  }
  try {
    size_t used = 0;
    out = std::stod(text, &used);
    return used == text.size() && std::isfinite(out);
  } catch (const std::exception&) {
    return false;
  }
}

unsigned labelcolor(const std::string& phase) {
  if (phase == "error") {
    return RED;
  }
  if (phase == "downloading" || phase == "extracting" ||
      phase == "transcoding" || phase == "buffering" ||
      phase == "download-progress" || phase == "queue-probe") {
    return YELLOW;
  }
  return PURPLE;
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

// fontstash sizes by hhea ascent - descent; canvas sizes by the em square.
float emscale(const std::string& fontpath) {
  std::ifstream file(fontpath, std::ios::binary);
  if (!file) {
    throw std::runtime_error("HUD font missing: " + fontpath);
  }
  const std::vector<uint8_t> data((std::istreambuf_iterator<char>(file)),
                                  std::istreambuf_iterator<char>());
  const uint16_t tables = be16(data, 4);
  size_t head = 0;
  size_t hhea = 0;
  for (uint16_t i = 0; i < tables; ++i) {
    const size_t record = 12 + size_t(i) * 16;
    const std::string tag(data.begin() + std::ptrdiff_t(record),
                          data.begin() + std::ptrdiff_t(record + 4));
    if (tag == "head") {
      head = be32(data, record + 8);
    } else if (tag == "hhea") {
      hhea = be32(data, record + 8);
    }
  }
  if (!head || !hhea) {
    throw std::runtime_error("HUD font has no head/hhea table");
  }
  const float upm = be16(data, head + 18);
  const float ascent = int16_t(be16(data, hhea + 4));
  const float descent = int16_t(be16(data, hhea + 6));
  return (ascent - descent) / upm;
}

void addfallbackfont(NVGcontext* vg, int basefont, const std::string& path,
                     const char* name) {
  if (!std::filesystem::exists(path)) {
    throw std::runtime_error("HUD unicode font missing: " + path);
  }
  const int font = nvgCreateFont(vg, name, path.c_str());
  if (font < 0) {
    throw std::runtime_error("HUD unicode font load failed: " + path);
  }
  if (!nvgAddFallbackFontId(vg, basefont, font)) {
    throw std::runtime_error("HUD unicode font fallback failed: " + path);
  }
}

unsigned compileshader(GLenum type, const char* source) {
  const GLuint shader = glCreateShader(type);
  glShaderSource(shader, 1, &source, nullptr);
  glCompileShader(shader);
  GLint ok = 0;
  glGetShaderiv(shader, GL_COMPILE_STATUS, &ok);
  if (!ok) {
    char log[2048] = {0};
    glGetShaderInfoLog(shader, sizeof(log), nullptr, log);
    glDeleteShader(shader);
    throw std::runtime_error(std::string("VHS shader compile failed: ") + log);
  }
  return shader;
}

void makefbo(unsigned& fbo, unsigned& tex, GLenum internal, unsigned* stencil) {
  glGenTextures(1, &tex);
  glBindTexture(GL_TEXTURE_2D, tex);
  glTexImage2D(GL_TEXTURE_2D, 0, GLint(internal), W, H, 0, GL_RGBA,
               GL_UNSIGNED_BYTE, nullptr);
  glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MIN_FILTER, GL_LINEAR);
  glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MAG_FILTER, GL_LINEAR);
  glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_WRAP_S, GL_CLAMP_TO_EDGE);
  glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_WRAP_T, GL_CLAMP_TO_EDGE);
  glGenFramebuffers(1, &fbo);
  glBindFramebuffer(GL_FRAMEBUFFER, fbo);
  glFramebufferTexture2D(GL_FRAMEBUFFER, GL_COLOR_ATTACHMENT0, GL_TEXTURE_2D,
                         tex, 0);
  if (stencil) {
    glGenRenderbuffers(1, stencil);
    glBindRenderbuffer(GL_RENDERBUFFER, *stencil);
    glRenderbufferStorage(GL_RENDERBUFFER, GL_DEPTH24_STENCIL8, W, H);
    glFramebufferRenderbuffer(GL_FRAMEBUFFER, GL_DEPTH_STENCIL_ATTACHMENT,
                              GL_RENDERBUFFER, *stencil);
  }
  if (glCheckFramebufferStatus(GL_FRAMEBUFFER) != GL_FRAMEBUFFER_COMPLETE) {
    throw std::runtime_error("compositor framebuffer incomplete");
  }
}

} // namespace

std::string hudphaselabel(const std::string& phase, const std::string& detail) {
  if (phase == "downloading") {
    return "media fetch";
  }
  if (phase == "extracting") {
    const auto parts = splitbar(detail);
    const std::string elapsed = trim(parts[0]);
    const std::string step = parts.size() > 1 ? trim(parts[1]) : "";
    if (!elapsed.empty() && !step.empty()) {
      return "media extract " + elapsed + " " + step;
    }
    if (!elapsed.empty()) {
      return "media extract " + elapsed;
    }
    return "media extract";
  }
  if (phase == "download-progress") {
    double pct = 0;
    if (tonumber(splitbar(detail)[0], pct)) {
      return pct >= 99 ? "media process"
                       : "media " + std::to_string(std::lround(pct)) + "%";
    }
    return "media fetch";
  }
  if (phase == "transcoding") {
    double pct = 0;
    if (tonumber(detail, pct) && pct > 0) {
      return "media process " + std::to_string(std::lround(pct)) + "%";
    }
    return "media process";
  }
  if (phase == "buffering" || phase == "playing") {
    return "";
  }
  if (phase == "error") {
    return "media error";
  }
  if (phase == "waiting" || phase == "waiting-for-url") {
    return "media waiting";
  }
  if (phase == "queue-probe") {
    static const std::regex scan("^(\\d+)/(\\d+)");
    std::smatch match;
    const std::string text = trim(detail);
    if (std::regex_search(text, match, scan)) {
      return "media " + match[1].str() + "/" + match[2].str();
    }
    return "media request";
  }
  if (phase == "ready") {
    return "media ready";
  }
  if (phase == "connected") {
    const std::string text = trim(detail);
    return text.empty() ? "media connected" : "media connected " + text;
  }
  if (phase == "starting") {
    return "media starting";
  }
  if (phase == "disconnected") {
    return "media disconnected";
  }
  if (phase == "idle") {
    return "media idle";
  }
  if (phase.empty()) {
    return "";
  }
  return "media " + phase;
}

void rgbatoi420(const uint8_t* rgba, int width, int height, uint8_t* i420) {
  uint8_t* yplane = i420;
  uint8_t* uplane = yplane + size_t(width) * height;
  uint8_t* vplane = uplane + size_t(width / 2) * (height / 2);
  for (int y = 0; y < height; ++y) {
    const uint8_t* row = rgba + size_t(y) * width * 4;
    for (int x = 0; x < width; ++x) {
      const int r = row[x * 4];
      const int g = row[x * 4 + 1];
      const int b = row[x * 4 + 2];
      yplane[size_t(y) * width + x] =
          uint8_t(((66 * r + 129 * g + 25 * b + 128) >> 8) + 16);
    }
  }
  for (int y = 0; y < height / 2; ++y) {
    for (int x = 0; x < width / 2; ++x) {
      int r = 0;
      int g = 0;
      int b = 0;
      for (int dy = 0; dy < 2; ++dy) {
        const uint8_t* px =
            rgba + (size_t(y * 2 + dy) * width + size_t(x * 2)) * 4;
        r += px[0] + px[4];
        g += px[1] + px[5];
        b += px[2] + px[6];
      }
      r = (r + 2) / 4;
      g = (g + 2) / 4;
      b = (b + 2) / 4;
      uplane[size_t(y) * (width / 2) + x] =
          uint8_t(((-38 * r - 74 * g + 112 * b + 128) >> 8) + 128);
      vplane[size_t(y) * (width / 2) + x] =
          uint8_t(((112 * r - 94 * g - 18 * b + 128) >> 8) + 128);
    }
  }
}

Compositor::Compositor(const std::string& fontpath, std::string presetsdir)
    : presetsdir_(std::move(presetsdir)),
      start_(std::chrono::steady_clock::now()) {
  fontscale_ = emscale(fontpath);
  vg_ = nvgCreateGL3(NVG_ANTIALIAS | NVG_STENCIL_STROKES);
  if (!vg_) {
    throw std::runtime_error("nanovg GL3 init failed");
  }
  font_ = nvgCreateFont(vg_, "ega", fontpath.c_str());
  if (font_ < 0) {
    throw std::runtime_error("HUD font load failed: " + fontpath);
  }
  const std::string fontdir =
      std::filesystem::path(fontpath).parent_path().string();
  addfallbackfont(
      vg_, font_,
      (std::filesystem::path(fontdir) / "NotoSans-Regular.ttf").string(),
      "notosans");
  addfallbackfont(
      vg_, font_,
      (std::filesystem::path(fontdir) / "NotoSansJP-Regular.otf").string(),
      "notosansjp");
  addfallbackfont(
      vg_, font_,
      (std::filesystem::path(fontdir) / "NotoSansSC-Regular.otf").string(),
      "notosanssc");
  addfallbackfont(
      vg_, font_,
      (std::filesystem::path(fontdir) / "NotoSansKR-Regular.otf").string(),
      "notosanskr");

  // Canvas pixels are sRGB; three.js decodes them on sample (SRGBColorSpace
  // CanvasTexture) and writes linear out, which VHS_GAIN compensates.
  makefbo(scenefbo_, scenetex_, GL_SRGB8_ALPHA8, &scenestencil_);
  makefbo(outfbo_, outtex_, GL_RGBA8, nullptr);

  std::vector<uint8_t> noise(size_t(NOISE_SIZE) * NOISE_SIZE * 4);
  std::mt19937 gen{std::random_device{}()};
  std::uniform_int_distribution<int> byte(0, 254);
  for (size_t i = 0; i < noise.size(); i += 4) {
    noise[i] = uint8_t(byte(gen));
    noise[i + 1] = uint8_t(byte(gen));
    noise[i + 2] = uint8_t(byte(gen));
    noise[i + 3] = 255;
  }
  glGenTextures(1, &noisetex_);
  glBindTexture(GL_TEXTURE_2D, noisetex_);
  glTexImage2D(GL_TEXTURE_2D, 0, GL_RGBA8, NOISE_SIZE, NOISE_SIZE, 0, GL_RGBA,
               GL_UNSIGNED_BYTE, noise.data());
  glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MIN_FILTER, GL_LINEAR);
  glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MAG_FILTER, GL_LINEAR);
  glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_WRAP_S, GL_REPEAT);
  glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_WRAP_T, GL_REPEAT);

  const GLuint vs = compileshader(GL_VERTEX_SHADER, VHS_VERTEX);
  const GLuint fs = compileshader(GL_FRAGMENT_SHADER, VHS_FRAGMENT);
  program_ = glCreateProgram();
  glAttachShader(program_, vs);
  glAttachShader(program_, fs);
  glLinkProgram(program_);
  glDeleteShader(vs);
  glDeleteShader(fs);
  GLint linked = 0;
  glGetProgramiv(program_, GL_LINK_STATUS, &linked);
  if (!linked) {
    throw std::runtime_error("VHS shader link failed");
  }
  glUseProgram(program_);
  const auto uniform = [this](const char* name) {
    return glGetUniformLocation(program_, name);
  };
  glUniform1i(uniform("tDiffuse"), 0);
  glUniform1i(uniform("noiseTexture"), 1);
  glUniform2f(uniform("vhsResolution"), 640.0f, 480.0f);
  glUniform1f(uniform("creaseNoise"), 1.0f);
  glUniform1f(uniform("creaseOpacity"), 0.5f);
  glUniform1f(uniform("tapeCreaseSmear"), 0.2f);
  glUniform1f(uniform("tapeCreaseIntensity"), 0.2f);
  glUniform1f(uniform("tapeCreaseJitter"), 0.1f);
  glUniform1f(uniform("tapeCreaseSpeed"), 0.5f);
  glUniform1f(uniform("tapeCreaseDiscoloration"), 1.0f);
  glUniform1f(uniform("bottomBorderThickness"), 6.0f);
  glUniform1f(uniform("bottomBorderJitter"), 6.0f);
  glUniform1f(uniform("noiseIntensity"), 0.1f);
  glUniform1f(uniform("gain"), 1.42f);
  utime_ = uniform("time");

  const float quad[] = {-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1};
  glGenVertexArrays(1, &vao_);
  glBindVertexArray(vao_);
  glGenBuffers(1, &vbo_);
  glBindBuffer(GL_ARRAY_BUFFER, vbo_);
  glBufferData(GL_ARRAY_BUFFER, sizeof(quad), quad, GL_STATIC_DRAW);
  glEnableVertexAttribArray(0);
  glVertexAttribPointer(0, 2, GL_FLOAT, GL_FALSE, 0, nullptr);
  glBindVertexArray(0);

  const GLsizeiptr nbytes = GLsizeiptr(size_t(W) * H * 4);
  glGenBuffers(2, pbo_);
  for (unsigned buf : pbo_) {
    glBindBuffer(GL_PIXEL_PACK_BUFFER, buf);
    glBufferData(GL_PIXEL_PACK_BUFFER, nbytes, nullptr, GL_STREAM_READ);
  }
  glBindBuffer(GL_PIXEL_PACK_BUFFER, 0);
  glBindFramebuffer(GL_FRAMEBUFFER, 0);
  viz_.reset();
}

Compositor::~Compositor() {
  for (void*& fence : pbofence_) {
    if (fence) {
      glClientWaitSync(reinterpret_cast<GLsync>(fence),
                       GL_SYNC_FLUSH_COMMANDS_BIT, 2000000000ull);
      glDeleteSync(reinterpret_cast<GLsync>(fence));
      fence = nullptr;
    }
  }
  glDeleteBuffers(2, pbo_);
  if (milkdropimage_) {
    nvgDeleteImage(vg_, milkdropimage_);
  }
  milkdrop_.reset();
  if (video_) {
    nvgDeleteImage(vg_, video_);
  }
  if (artwork_) {
    nvgDeleteImage(vg_, artwork_);
  }
  if (vg_) {
    nvgDeleteGL3(vg_);
  }
  glDeleteBuffers(1, &vbo_);
  glDeleteVertexArrays(1, &vao_);
  glDeleteProgram(program_);
  glDeleteTextures(1, &noisetex_);
  glDeleteFramebuffers(1, &outfbo_);
  glDeleteTextures(1, &outtex_);
  glDeleteRenderbuffers(1, &scenestencil_);
  glDeleteFramebuffers(1, &scenefbo_);
  glDeleteTextures(1, &scenetex_);
}

void Compositor::setvideo(const RgbaImage& image) {
  if (video_ && (videowidth_ != image.width || videoheight_ != image.height)) {
    nvgDeleteImage(vg_, video_);
    video_ = 0;
  }
  if (!video_) {
    video_ = nvgCreateImageRGBA(vg_, image.width, image.height,
                                NVG_IMAGE_NEAREST, image.rgba.data());
    videowidth_ = image.width;
    videoheight_ = image.height;
    return;
  }
  nvgUpdateImage(vg_, video_, image.rgba.data());
}

void Compositor::clearvideo() {
  if (video_) {
    nvgDeleteImage(vg_, video_);
    video_ = 0;
  }
  videowidth_ = 0;
  videoheight_ = 0;
}

void Compositor::setartwork(const RgbaImage* image) {
  if (artwork_) {
    nvgDeleteImage(vg_, artwork_);
    artwork_ = 0;
  }
  artworkwidth_ = 0;
  artworkheight_ = 0;
  if (image) {
    artwork_ = nvgCreateImageRGBA(vg_, image->width, image->height, 0,
                                  image->rgba.data());
    artworkwidth_ = image->width;
    artworkheight_ = image->height;
  }
}

void Compositor::resetviz() {
  viz_.reset();
  milkdroploaded_.clear();
}

int Compositor::rendermilkdrop(const std::string& name, Analyser& analyser) {
  if (!milkdrop_) {
    milkdrop_ = std::make_unique<MilkdropRenderer>(presetsdir_);
  }
  if (name != milkdroploaded_) {
    milkdroploaded_ = name;
    try {
      milkdrop_->load(name);
    } catch (const std::exception& err) {
      statusline(std::string("mediapipe: ") + err.what());
    }
  }
  const unsigned tex = milkdrop_->render(analyser);
  if (!milkdropimage_) {
    milkdropimage_ = nvglCreateImageFromHandleGL3(
        vg_, tex, W, H, int(NVG_IMAGE_FLIPY) | int(NVG_IMAGE_NODELETE));
  }
  return milkdropimage_;
}

void Compositor::drawmarqueeline(const std::string& text, float y, float size,
                                 float lineh, double now) {
  const std::string trimmed = trim(text);
  if (trimmed.empty()) {
    return;
  }
  const float rowy = std::floor(y);
  nvgFontFaceId(vg_, font_);
  nvgFontSize(vg_, size * fontscale_);
  nvgTextAlign(vg_, NVG_ALIGN_LEFT | NVG_ALIGN_TOP);
  // Snap scroll to glyph cells so the bitmap font stays on its pixel grid.
  const int cellw = std::max(
      1, int(std::lround(nvgTextBounds(vg_, 0, 0, "M", nullptr, nullptr))));
  const int textw =
      std::max(cellw, int(std::ceil(nvgTextBounds(vg_, 0, 0, trimmed.c_str(),
                                                  nullptr, nullptr))));
  const int gap =
      std::max(cellw, int(std::lround(double(MARQUEE_GAP_PX) / cellw)) * cellw);
  const int cycle = textw + gap;
  const long long raw = (long long)(std::floor(now * MARQUEE_SPEED_PX));
  const long long offset = (raw / cellw) * cellw;
  const int x0 = -int(((offset % cycle) + cycle) % cycle);
  nvgSave(vg_);
  nvgScissor(vg_, 0, rowy, W, lineh);
  for (int x = x0; x < W; x += cycle) {
    nvgFillColor(vg_, nvgRGB(0, 0, 0));
    for (const auto& d : OUTLINE_DIRS) {
      nvgText(vg_, float(x + d[0]), rowy + d[1], trimmed.c_str(), nullptr);
    }
    nvgFillColor(vg_, hex(PURPLE));
    nvgText(vg_, float(x), rowy, trimmed.c_str(), nullptr);
  }
  nvgRestore(vg_);
}

void Compositor::drawhud(const CompositorScene& scene, double now) {
  const std::string label = hudphaselabel(scene.hud.phase, scene.hud.detail);
  const std::string meta =
      scene.hud.metalines.empty() ? "" : trim(scene.hud.metalines[0]);
  const std::string viz = scene.mode == CompositorMode::Audio
                              ? formatpresetlabel(scene.vizpreset)
                              : "";
  int barh = 0;
  if (!meta.empty()) {
    barh += MARQUEE_LINE_H;
  }
  if (!viz.empty()) {
    barh += MARQUEE_VIZ_LINE_H;
  }
  if (barh > 0) {
    barh += MARQUEE_PAD_Y * 2;
    fillrect(vg_, 0, 0, W, float(barh), nvgRGBAf(0, 0, 0, BAR_BG_ALPHA));
    float y = MARQUEE_PAD_Y;
    if (!meta.empty()) {
      drawmarqueeline(meta, y, FONT_PX, MARQUEE_LINE_H, now);
      y += MARQUEE_LINE_H;
    }
    if (!viz.empty()) {
      drawmarqueeline(viz, y, FONT_VIZ_PX, MARQUEE_VIZ_LINE_H, now);
    }
  }
  if (!label.empty()) {
    const float bary = float(H - STATUS_BAR_H);
    fillrect(vg_, 0, bary, W, STATUS_BAR_H, nvgRGBAf(0, 0, 0, BAR_BG_ALPHA));
    nvgFontFaceId(vg_, font_);
    nvgFontSize(vg_, FONT_STATUS_PX * fontscale_);
    nvgTextAlign(vg_, NVG_ALIGN_LEFT | NVG_ALIGN_MIDDLE);
    const float labely = std::floor(bary + STATUS_BAR_H * 0.5f);
    nvgFillColor(vg_, nvgRGB(0, 0, 0));
    for (const auto& d : OUTLINE_DIRS) {
      nvgText(vg_, float(4 + d[0]), labely + d[1], label.c_str(), nullptr);
    }
    nvgFillColor(vg_, hex(labelcolor(scene.hud.phase)));
    nvgText(vg_, 4, labely, label.c_str(), nullptr);
  }
  if (scene.progress >= 0) {
    const float bary = float(H - PROGRESS_HEIGHT);
    fillrect(vg_, 0, bary, W, PROGRESS_HEIGHT,
             nvgRGBAf(0, 0, 0, PROGRESS_TRACK_ALPHA));
    const float fillw = std::floor(W * float(scene.progress));
    if (fillw > 0) {
      fillrect(vg_, 0, bary, fillw, PROGRESS_HEIGHT, hex(PURPLE));
    }
  }
}

void Compositor::vhspass(double now) {
  glBindFramebuffer(GL_FRAMEBUFFER, outfbo_);
  glViewport(0, 0, W, H);
  glDisable(GL_BLEND);
  glDisable(GL_STENCIL_TEST);
  glDisable(GL_SCISSOR_TEST);
  glDisable(GL_CULL_FACE);
  glUseProgram(program_);
  glUniform1f(utime_, float(now));
  glActiveTexture(GL_TEXTURE0);
  glBindTexture(GL_TEXTURE_2D, scenetex_);
  glActiveTexture(GL_TEXTURE1);
  glBindTexture(GL_TEXTURE_2D, noisetex_);
  glBindVertexArray(vao_);
  glDrawArrays(GL_TRIANGLES, 0, 6);
  glBindVertexArray(0);
  glActiveTexture(GL_TEXTURE0);
}

void Compositor::readback(std::vector<uint8_t>& rgba) {
  const size_t nbytes = size_t(W) * H * 4;
  rgba.resize(nbytes);
  glPixelStorei(GL_PACK_ALIGNMENT, 1);

  const int write = pbowrite_;
  if (pbofence_[write]) {
    glDeleteSync(reinterpret_cast<GLsync>(pbofence_[write]));
    pbofence_[write] = nullptr;
  }
  glBindBuffer(GL_PIXEL_PACK_BUFFER, pbo_[write]);
  glReadPixels(0, 0, W, H, GL_RGBA, GL_UNSIGNED_BYTE, nullptr);
  pbofence_[write] = glFenceSync(GL_SYNC_GPU_COMMANDS_COMPLETE, 0);
  pbofilled_[write] = true;
  glBindBuffer(GL_PIXEL_PACK_BUFFER, 0);

  // First frame has nothing finished yet, so wait on the read just issued.
  // After that, copy the previous read. Its DMA overlapped the last encode.
  const int prev = write ^ 1;
  const int src = pbofilled_[prev] ? prev : write;
  const GLsync fence = reinterpret_cast<GLsync>(pbofence_[src]);
  if (fence) {
    const GLuint64 waitns = 2000000000ull;
    const GLenum waited =
        glClientWaitSync(fence, GL_SYNC_FLUSH_COMMANDS_BIT, waitns);
    if (waited == GL_TIMEOUT_EXPIRED || waited == GL_WAIT_FAILED) {
      throw std::runtime_error("board TV readback timed out");
    }
  }
  glBindBuffer(GL_PIXEL_PACK_BUFFER, pbo_[src]);
  const void* pixels = glMapBufferRange(GL_PIXEL_PACK_BUFFER, 0,
                                        GLsizeiptr(nbytes), GL_MAP_READ_BIT);
  if (!pixels) {
    glBindBuffer(GL_PIXEL_PACK_BUFFER, 0);
    throw std::runtime_error("board TV readback map failed");
  }
  std::memcpy(rgba.data(), pixels, nbytes);
  glUnmapBuffer(GL_PIXEL_PACK_BUFFER);
  glBindBuffer(GL_PIXEL_PACK_BUFFER, 0);
  pbowrite_ ^= 1;
}

void Compositor::render(const CompositorScene& scene, Analyser& analyser,
                        std::vector<uint8_t>& rgba) {
  const double now =
      std::chrono::duration<double>(std::chrono::steady_clock::now() - start_)
          .count();
  const std::string milkdrop = scene.mode == CompositorMode::Audio
                                   ? milkdropname(scene.vizpreset)
                                   : std::string();
  const int milkdropimage =
      milkdrop.empty() ? 0 : rendermilkdrop(milkdrop, analyser);
  glBindFramebuffer(GL_FRAMEBUFFER, scenefbo_);
  glViewport(0, 0, W, H);
  glClearColor(0, 0, 0, 1);
  glClear(GL_COLOR_BUFFER_BIT | GL_STENCIL_BUFFER_BIT);
  nvgBeginFrame(vg_, W, H, 1.0f);
  if (scene.mode == CompositorMode::Video && video_) {
    // drawcontain: frames arrive already contain-fit; center them.
    fillrect(vg_, 0, 0, W, H, hex(BG));
    const float dx = float(W - videowidth_) / 2;
    const float dy = float(H - videoheight_) / 2;
    nvgBeginPath(vg_);
    nvgRect(vg_, dx, dy, float(videowidth_), float(videoheight_));
    nvgFillPaint(vg_, nvgImagePattern(vg_, dx, dy, float(videowidth_),
                                      float(videoheight_), 0, video_, 1.0f));
    nvgFill(vg_);
  } else if (milkdropimage) {
    drawmilkdropframe(vg_, milkdropimage, artwork_, artworkwidth_,
                      artworkheight_);
  } else if (scene.mode == CompositorMode::Audio) {
    viz_.draw(vg_, scene.vizpreset, analyser, artwork_, artworkwidth_,
              artworkheight_);
  } else {
    fillrect(vg_, 0, 0, W, H, hex(BG));
  }
  drawhud(scene, now);
  nvgEndFrame(vg_);
  vhspass(now);
  readback(rgba);
  glBindFramebuffer(GL_FRAMEBUFFER, 0);
}

} // namespace mediapipe

#include <cmath>
#include <cstdarg>
#include <cstdio>
#include <cstring>
#include <random>
#include <string>
#include <vector>

#include <doctest/doctest.h>
#include <glad/glad.h>

#include "media/analyser.h"
#include "media/broadcastcapture.h"
#include "media/compositor.h"
#include "media/glcontext.h"
#include "media/mediatypes.h"
#include "media/milkdrop.h"
#include "media/swsframe.h"
#include "media/visualizer.h"

extern "C" {
#include <libavutil/frame.h>
#include <libavutil/log.h>
#include <libavutil/pixfmt.h>
#include <libswscale/swscale.h>
}

using namespace mediapipe;

namespace {

void pushtone(Analyser& analyser, double hz, float amplitude, int frames) {
  std::vector<float> stereo(size_t(frames) * 2);
  for (int i = 0; i < frames; ++i) {
    const float v =
        amplitude * float(std::sin(2 * 3.14159265358979 * hz * i / 48000.0));
    stereo[size_t(i) * 2] = v;
    stereo[size_t(i) * 2 + 1] = v;
  }
  analyser.push(stereo.data(), size_t(frames));
}

} // namespace

TEST_CASE("analyser silence matches web audio byte floor") {
  Analyser analyser;
  std::vector<uint8_t> freq;
  std::vector<uint8_t> time;
  analyser.bytefrequency(freq);
  analyser.bytetimedomain(time);
  REQUIRE(freq.size() == size_t(ANALYSER_BIN_COUNT));
  REQUIRE(time.size() == size_t(ANALYSER_FFT_SIZE));
  for (uint8_t b : freq) {
    CHECK(b == 0);
  }
  for (uint8_t b : time) {
    CHECK(b == 128);
  }
}

TEST_CASE("analyser tone peaks at its bin") {
  Analyser analyser;
  // Bin 40 of a 2048-point FFT at 48 kHz.
  const double hz = 40 * 48000.0 / ANALYSER_FFT_SIZE;
  std::vector<uint8_t> freq;
  for (int pass = 0; pass < 30; ++pass) {
    pushtone(analyser, hz, 0.01f, ANALYSER_FFT_SIZE);
    analyser.bytefrequency(freq);
  }
  size_t best = 0;
  for (size_t k = 1; k < freq.size(); ++k) {
    if (freq[k] > freq[best]) {
      best = k;
    }
  }
  CHECK(best == 40);
  // 0.01 * 0.42 (Blackman coherent gain) / 2 = -53.6 dB -> byte 169.
  CHECK(int(freq[40]) == doctest::Approx(169).epsilon(0.02));
  CHECK(freq[39] < freq[40]);
  CHECK(freq[41] < freq[40]);
  CHECK(freq[400] == 0);
  analyser.reset();
  analyser.bytefrequency(freq);
  CHECK(freq[40] == 0);
}

TEST_CASE("rgbatoi420 bt601 limited range") {
  std::vector<uint8_t> rgba(2 * 2 * 4, 255);
  std::vector<uint8_t> i420(2 * 2 + 2);
  rgbatoi420(rgba.data(), 2, 2, i420.data());
  CHECK(int(i420[0]) == doctest::Approx(235).epsilon(0.01));
  CHECK(int(i420[4]) == doctest::Approx(128).epsilon(0.02));
  CHECK(int(i420[5]) == doctest::Approx(128).epsilon(0.02));
  for (size_t i = 0; i < rgba.size(); i += 4) {
    rgba[i] = rgba[i + 1] = rgba[i + 2] = 0;
  }
  rgbatoi420(rgba.data(), 2, 2, i420.data());
  CHECK(int(i420[0]) == doctest::Approx(16).epsilon(0.05));
}

TEST_CASE("visualizer preset labels") {
  CHECK(formatpresetlabel(VIZ_PRESET_CLASSICBARS) == "classic bars");
  CHECK(formatpresetlabel(VIZ_PRESET_CLASSICSCOPE) == "classic scope");
  CHECK(formatpresetlabel("milkdrop:Geiss - Spiral") == "Geiss - Spiral");
  CHECK(milkdropname(VIZ_PRESET_CLASSICBARS).empty());
  const auto classic = vizpresetpool({});
  for (int i = 0; i < 20; ++i) {
    CHECK(pickotherrandompreset(classic, VIZ_PRESET_CLASSICBARS) ==
          VIZ_PRESET_CLASSICSCOPE);
  }
  const auto pool = vizpresetpool({"milkdrop:a", "milkdrop:b"});
  CHECK(pool.size() == 8);
  CHECK(pool.back() == "milkdrop:b");
}

TEST_CASE("analyser drainmono returns each pushed sample once") {
  Analyser analyser;
  std::vector<float> out;
  analyser.drainmono(out);
  CHECK(out.empty());
  const float stereo[] = {0.5f, 0.5f, -1.0f, 0.0f};
  analyser.push(stereo, 2);
  analyser.drainmono(out);
  REQUIRE(out.size() == 2);
  CHECK(out[0] == doctest::Approx(0.5f));
  CHECK(out[1] == doctest::Approx(-0.5f));
  analyser.drainmono(out);
  CHECK(out.empty());
}

// Phase 3 gate: every vendored preset loads and is non-black by frame 30.
TEST_CASE("milkdrop presets load and render non-black within 30 frames") {
  const auto ids = listmilkdroppresets(MEDIAPIPE_PRESETS_DIR);
  GlContext gl;
  gl.makecurrent();
  std::mt19937 gen{7};
  std::uniform_real_distribution<float> noise(-1.0f, 1.0f);
  std::vector<uint8_t> rgba(size_t(BOARDTV_WIDTH) * BOARDTV_HEIGHT * 4);
  std::vector<std::string> failures;
  for (const auto& id : ids) {
    const std::string name = milkdropname(id);
    Analyser analyser;
    MilkdropRenderer milkdrop(MEDIAPIPE_PRESETS_DIR);
    try {
      milkdrop.load(name);
    } catch (const std::exception& err) {
      failures.push_back(err.what());
      continue;
    }
    unsigned tex = 0;
    const int frames = 30;
    const int samples = 48000 / BOARDTV_FPS;
    std::vector<float> stereo(size_t(samples) * 2);
    for (int frame = 0; frame < frames; ++frame) {
      // 110 Hz tone with a noise kick every 8 frames.
      const float kick = frame % 8 < 2 ? 0.8f : 0.1f;
      for (int i = 0; i < samples; ++i) {
        const double t = double(frame * samples + i) / 48000.0;
        const float v = 0.5f * float(std::sin(2 * 3.14159265358979 * 110 * t)) +
                        kick * noise(gen);
        stereo[size_t(i) * 2] = v;
        stereo[size_t(i) * 2 + 1] = v;
      }
      analyser.push(stereo.data(), size_t(samples));
      tex = milkdrop.render(analyser);
    }
    glBindTexture(GL_TEXTURE_2D, tex);
    glGetTexImage(GL_TEXTURE_2D, 0, GL_RGBA, GL_UNSIGNED_BYTE, rgba.data());
    glBindTexture(GL_TEXTURE_2D, 0);
    double luma = 0;
    for (size_t i = 0; i < rgba.size(); i += 4) {
      luma += 0.299 * rgba[i] + 0.587 * rgba[i + 1] + 0.114 * rgba[i + 2];
    }
    luma /= double(rgba.size() / 4);
    MESSAGE(name << " luma " << luma);
    if (luma < 2.0) {
      failures.push_back(name + ": black (mean luma " + std::to_string(luma) +
                         ")");
    }
  }
  for (const auto& failure : failures) {
    MESSAGE("FAIL " << failure);
  }
  CHECK(failures.empty());
}

namespace {

int g_swswarn = 0;

void swswarncounter(void* ptr, int level, const char* fmt, va_list vl) {
  (void)ptr;
  (void)level;
  char line[1024];
  vsnprintf(line, sizeof(line), fmt, vl);
  if (std::string(line).find("deprecated pixel format") != std::string::npos) {
    g_swswarn += 1;
  }
}

void fillyuv(AVFrame* frame, uint8_t y, uint8_t u, uint8_t v) {
  for (int row = 0; row < frame->height; ++row) {
    std::memset(frame->data[0] + row * frame->linesize[0], y,
                size_t(frame->width));
  }
  const int ch = (frame->height + 1) / 2;
  const int cw = (frame->width + 1) / 2;
  for (int row = 0; row < ch; ++row) {
    std::memset(frame->data[1] + row * frame->linesize[1], u, size_t(cw));
    std::memset(frame->data[2] + row * frame->linesize[2], v, size_t(cw));
  }
}

std::vector<uint8_t> scalergba(const AVFrame* frame) {
  SwsContext* sws = swsgetcached(nullptr, frame, frame->width, frame->height,
                                 AV_PIX_FMT_RGBA, SWS_POINT);
  REQUIRE(sws);
  std::vector<uint8_t> rgba(size_t(frame->width) * size_t(frame->height) * 4);
  uint8_t* dst[4] = {rgba.data(), nullptr, nullptr, nullptr};
  int dststride[4] = {frame->width * 4, 0, 0, 0};
  sws_scale(sws, frame->data, frame->linesize, 0, frame->height, dst,
            dststride);
  sws_freeContext(sws);
  return rgba;
}

} // namespace

TEST_CASE("swscale maps yuvj420p without deprecated format warning") {
  AVFrame* frame = av_frame_alloc();
  REQUIRE(frame);
  frame->format = AV_PIX_FMT_YUVJ420P;
  frame->width = 16;
  frame->height = 16;
  frame->color_range = AVCOL_RANGE_JPEG;
  frame->colorspace = AVCOL_SPC_BT470BG;
  REQUIRE(av_frame_get_buffer(frame, 32) >= 0);
  fillyuv(frame, 0, 128, 128);
  g_swswarn = 0;
  av_log_set_callback(swswarncounter);
  const std::vector<uint8_t> jpegblack = scalergba(frame);
  fillyuv(frame, 16, 128, 128);
  const std::vector<uint8_t> jpegdark = scalergba(frame);
  av_log_set_callback(av_log_default_callback);
  av_frame_free(&frame);
  CHECK(g_swswarn == 0);
  // Full-range JPEG: Y=0 is black and Y=16 is a dark gray, not black.
  CHECK(jpegblack[0] <= 2);
  CHECK(jpegblack[1] <= 2);
  CHECK(jpegblack[2] <= 2);
  CHECK(jpegdark[0] >= 10);
  CHECK(jpegdark[0] <= 24);
}

TEST_CASE("swscale keeps limited yuv420p range") {
  AVFrame* frame = av_frame_alloc();
  REQUIRE(frame);
  frame->format = AV_PIX_FMT_YUV420P;
  frame->width = 16;
  frame->height = 16;
  frame->color_range = AVCOL_RANGE_MPEG;
  frame->colorspace = AVCOL_SPC_BT709;
  REQUIRE(av_frame_get_buffer(frame, 32) >= 0);
  fillyuv(frame, 16, 128, 128);
  const std::vector<uint8_t> limitedblack = scalergba(frame);
  av_frame_free(&frame);
  CHECK(limitedblack[0] <= 2);
  CHECK(limitedblack[1] <= 2);
  CHECK(limitedblack[2] <= 2);
}

TEST_CASE("pcmfloattos16 matches pcmaudio.ts float32tos16le") {
  CHECK(pcmfloattos16(0.0f) == 0);
  CHECK(pcmfloattos16(1.0f) == 32767);
  CHECK(pcmfloattos16(2.0f) == 32767);
  CHECK(pcmfloattos16(-1.0f) == -32768);
  CHECK(pcmfloattos16(-2.0f) == -32768);
  // Math.round(-0.5) is -0 (rounds toward +inf).
  CHECK(pcmfloattos16(-0.5f / 32768.0f) == 0);
  CHECK(pcmfloattos16(0.5f) == 16384);
}

TEST_CASE("compositor HUD draws unicode fallback glyphs") {
  GlContext gl;
  gl.makecurrent();
  Compositor compositor(std::string(MEDIAPIPE_FONTS_DIR) + "/IBMEGA8x14.ttf",
                        MEDIAPIPE_PRESETS_DIR);
  Analyser analyser;
  CompositorScene empty;
  CompositorScene unicode;
  unicode.hud.metalines = {"日本語テスト — café ’90s 한글"};
  std::vector<uint8_t> blank;
  std::vector<uint8_t> drawn;
  // PBO readback returns the previous frame after the first call.
  compositor.render(empty, analyser, blank);
  compositor.render(empty, analyser, blank);
  compositor.render(unicode, analyser, drawn);
  compositor.render(unicode, analyser, drawn);
  REQUIRE(blank.size() == drawn.size());
  int changed = 0;
  for (size_t at = 0; at + 3 < blank.size(); at += 4) {
    if (blank[at] != drawn[at] || blank[at + 1] != drawn[at + 1] ||
        blank[at + 2] != drawn[at + 2]) {
      ++changed;
    }
  }
  CHECK(changed > 80);
}

TEST_CASE("BroadcastCapture idle output is black video and silence") {
  BroadcastCapture capture([](const std::string&) {});
  CHECK_FALSE(capture.hasframe());
  const auto frame = capture.composeframe();
  REQUIRE(frame);
  CHECK(frame->size() == size_t(BROADCAST_WIDTH) * BROADCAST_HEIGHT * 3 / 2);
  CHECK((*frame)[0] == 16);
  CHECK((*frame)[size_t(BROADCAST_WIDTH) * BROADCAST_HEIGHT] == 128);
  std::vector<int16_t> live(960 * 2, 7);
  std::vector<int16_t> vod(960 * 2, 7);
  capture.mixaudio(live.data(), vod.data(), 960);
  CHECK(live[0] == 0);
  CHECK(vod[1919] == 0);
  capture.mixaudio(live.data(), nullptr, 960);
}

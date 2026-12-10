#include <cmath>
#include <vector>

#include <doctest/doctest.h>

#include "media/analyser.h"
#include "media/broadcastcapture.h"
#include "media/compositor.h"
#include "media/visualizer.h"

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
  for (int i = 0; i < 20; ++i) {
    CHECK(pickotherrandompreset(VIZ_PRESET_CLASSICBARS) ==
          VIZ_PRESET_CLASSICSCOPE);
  }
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

TEST_CASE("BroadcastCapture idle output is black video and silence") {
  BroadcastCapture capture([](const std::string&) {});
  const auto frame = capture.composeframe();
  REQUIRE(frame);
  CHECK(frame->size() == size_t(BROADCAST_WIDTH) * BROADCAST_HEIGHT * 4);
  CHECK((*frame)[0] == 0);
  CHECK((*frame)[3] == 255);
  std::vector<int16_t> live(960 * 2, 7);
  std::vector<int16_t> vod(960 * 2, 7);
  capture.mixaudio(live.data(), vod.data(), 960);
  CHECK(live[0] == 0);
  CHECK(vod[1919] == 0);
  capture.mixaudio(live.data(), nullptr, 960);
}

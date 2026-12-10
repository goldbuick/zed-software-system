#pragma once

#include <complex>
#include <cstdint>
#include <mutex>
#include <vector>

namespace mediapipe {

const int ANALYSER_FFT_SIZE = 2048;
const int ANALYSER_BIN_COUNT = ANALYSER_FFT_SIZE / 2;

// Web Audio AnalyserNode (fftSize 2048, smoothingTimeConstant 0.8,
// minDecibels -100, maxDecibels -30) over the mono downmix of playback.
class Analyser {
public:
  Analyser();
  Analyser(const Analyser&) = delete;
  Analyser& operator=(const Analyser&) = delete;

  // Interleaved stereo float frames, from the audio thread.
  void push(const float* stereo, size_t frames);
  void reset();
  // getByteTimeDomainData / getByteFrequencyData equivalents.
  void bytetimedomain(std::vector<uint8_t>& out);
  void bytefrequency(std::vector<uint8_t>& out);
  // Mono samples pushed since the previous drain (at most one ring), oldest
  // first. Single consumer: the board TV render thread (projectM PCM feed).
  void drainmono(std::vector<float>& out);

private:
  std::vector<float> snapshot();

  std::mutex fftmu_;
  std::mutex mu_;
  std::vector<float> ring_;
  size_t head_ = 0;
  size_t pending_ = 0;
  std::vector<std::complex<float>> twiddles_;
  std::vector<uint32_t> bitreverse_;
  std::vector<std::complex<float>> spectrum_;
  std::vector<float> window_;
  std::vector<float> smoothed_;
};

} // namespace mediapipe

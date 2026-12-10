#include "media/analyser.h"

#include <algorithm>
#include <cmath>

namespace mediapipe {

namespace {

const float SMOOTHING = 0.8f;
const float MIN_DB = -100.0f;
const float MAX_DB = -30.0f;
const double PI = 3.14159265358979323846;

} // namespace

Analyser::Analyser()
    : ring_(ANALYSER_FFT_SIZE, 0.0f), window_(ANALYSER_FFT_SIZE),
      smoothed_(ANALYSER_BIN_COUNT, 0.0f) {
  const int n = ANALYSER_FFT_SIZE;
  int bits = 0;
  while ((1 << bits) < n) {
    ++bits;
  }
  bitreverse_.resize(size_t(n));
  for (int i = 0; i < n; ++i) {
    uint32_t r = 0;
    for (int b = 0; b < bits; ++b) {
      r |= uint32_t((i >> b) & 1) << (bits - 1 - b);
    }
    bitreverse_[size_t(i)] = r;
  }
  twiddles_.resize(size_t(n / 2));
  for (int k = 0; k < n / 2; ++k) {
    const double angle = -2 * PI * k / n;
    twiddles_[size_t(k)] = {float(std::cos(angle)), float(std::sin(angle))};
  }
  spectrum_.resize(size_t(n));
  // Web Audio's Blackman window (alpha 0.16).
  for (int i = 0; i < ANALYSER_FFT_SIZE; ++i) {
    const double x = double(i) / ANALYSER_FFT_SIZE;
    window_[size_t(i)] =
        float(0.42 - 0.5 * std::cos(2 * PI * x) + 0.08 * std::cos(4 * PI * x));
  }
}

void Analyser::push(const float* stereo, size_t frames) {
  std::lock_guard<std::mutex> lock(mu_);
  for (size_t i = 0; i < frames; ++i) {
    ring_[head_] = 0.5f * (stereo[i * 2] + stereo[i * 2 + 1]);
    head_ = (head_ + 1) % ring_.size();
  }
  pending_ = std::min(ring_.size(), pending_ + frames);
}

void Analyser::drainmono(std::vector<float>& out) {
  std::lock_guard<std::mutex> lock(mu_);
  out.resize(pending_);
  const size_t start = (head_ + ring_.size() - pending_) % ring_.size();
  for (size_t i = 0; i < pending_; ++i) {
    out[i] = ring_[(start + i) % ring_.size()];
  }
  pending_ = 0;
}

void Analyser::reset() {
  std::lock_guard<std::mutex> fftlock(fftmu_);
  std::lock_guard<std::mutex> lock(mu_);
  std::fill(ring_.begin(), ring_.end(), 0.0f);
  std::fill(smoothed_.begin(), smoothed_.end(), 0.0f);
  head_ = 0;
  pending_ = 0;
}

std::vector<float> Analyser::snapshot() {
  std::lock_guard<std::mutex> lock(mu_);
  std::vector<float> out(ring_.size());
  for (size_t i = 0; i < ring_.size(); ++i) {
    out[i] = ring_[(head_ + i) % ring_.size()];
  }
  return out;
}

void Analyser::bytetimedomain(std::vector<uint8_t>& out) {
  const std::vector<float> samples = snapshot();
  out.resize(samples.size());
  for (size_t i = 0; i < samples.size(); ++i) {
    const float scaled = 128.0f * (samples[i] + 1.0f);
    out[i] = uint8_t(std::clamp(std::floor(scaled), 0.0f, 255.0f));
  }
}

void Analyser::bytefrequency(std::vector<uint8_t>& out) {
  std::lock_guard<std::mutex> fftlock(fftmu_);
  const std::vector<float> samples = snapshot();
  const size_t n = size_t(ANALYSER_FFT_SIZE);
  for (size_t i = 0; i < n; ++i) {
    spectrum_[bitreverse_[i]] = {samples[i] * window_[i], 0.0f};
  }
  for (size_t len = 2; len <= n; len <<= 1) {
    const size_t half = len / 2;
    const size_t stride = n / len;
    for (size_t start = 0; start < n; start += len) {
      for (size_t j = 0; j < half; ++j) {
        const std::complex<float> t =
            twiddles_[j * stride] * spectrum_[start + j + half];
        const std::complex<float> u = spectrum_[start + j];
        spectrum_[start + j] = u + t;
        spectrum_[start + j + half] = u - t;
      }
    }
  }
  const float scale = 1.0f / ANALYSER_FFT_SIZE;
  out.resize(ANALYSER_BIN_COUNT);
  for (int k = 0; k < ANALYSER_BIN_COUNT; ++k) {
    const float magnitude = std::abs(spectrum_[size_t(k)]) * scale;
    float& smooth = smoothed_[size_t(k)];
    smooth = SMOOTHING * smooth + (1.0f - SMOOTHING) * magnitude;
    if (!std::isfinite(smooth)) {
      smooth = 0.0f;
    }
    const float db = smooth > 0 ? 20.0f * std::log10(smooth) : MIN_DB - 1;
    const float scaled = 255.0f / (MAX_DB - MIN_DB) * (db - MIN_DB);
    out[size_t(k)] = uint8_t(std::clamp(std::floor(scaled), 0.0f, 255.0f));
  }
}

} // namespace mediapipe

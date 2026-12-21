/**
 * ZSS DaisySP synth — WASM entry points.
 *
 * Implementation is split under native/zss/ by DaisySP category:
 *   control, synthesis (osc/voice), drums, effects, dynamics (main bus).
 * See native/zss/README.md for the module map.
 *
 * Control layout: wasmsabchannels.ts / daisycontrol.ts
 */
#ifdef __arm__
#undef __arm__
#endif

#include <cmath>
#include <cstring>

#include "zss/zss_config.h"
#include "zss/zss_internal.h"

using zss_daisy::advanceplayvibratolfos;
using zss_daisy::applydueplayevents;
using zss_daisy::compactplayapplied;
using zss_daisy::g_control;
using zss_daisy::g_engine;
using zss_daisy::initengine;
using zss_daisy::initmainchain;
using zss_daisy::kControlLen;
using zss_daisy::kMainCompBypassIdx;
using zss_daisy::kMainLimBypassIdx;
using zss_daisy::kMainScBypassIdx;
using zss_daisy::kMainScKeyMuteIdx;
using zss_daisy::kMainVolIdx;
using zss_daisy::off_main;
using zss_daisy::processvoice;
using zss_daisy::readbgplayvolume;
using zss_daisy::readctrl;
using zss_daisy::readdrumvolume;
using zss_daisy::readmastervolume;
using zss_daisy::readplayvolume;
using zss_daisy::readttsvolume;
using zss_daisy::readvibratosab;
using zss_daisy::syncplaygeneration;
using zss_daisy::updateplayvibratodepth;

extern "C" {

void zss_init(float sample_rate) {
  std::memset(g_control, 0, sizeof(g_control));
  g_control[off_main()] = 90.0;
  g_control[off_main() + 1] = 90.0;
  g_control[off_main() + 2] = 90.0;
  g_control[off_main() + kMainCompBypassIdx] = 0.0;
  g_control[off_main() + kMainScBypassIdx] = 0.0;
  g_control[off_main() + kMainScKeyMuteIdx] = 0.0;
  g_control[off_main() + kMainVolIdx] = 50.0;
  g_control[off_main() + kMainLimBypassIdx] = 0.0;
  initengine(sample_rate > 0.f ? sample_rate : 44100.f);
  g_engine.cached_playgain = readplayvolume();
  g_engine.cached_bggain = readbgplayvolume();
  g_engine.cached_ttsgain = readttsvolume();
  g_engine.cached_drumgain = readdrumvolume();
  g_engine.cached_playraw = 90.f;
  g_engine.cached_bgraw = 90.f;
  g_engine.cached_ttsraw = 90.f;
  g_engine.cached_volraw = 50.f;
  g_engine.playvolprev = 90.f;
}

double* zss_control_ptr() { return g_control; }

int zss_control_len() { return kControlLen; }

/** 2 = manual delay-line razzle (post–DaisySP Chorus) */
float zss_razzle_tag() { return 2.f; }

void zss_process(float* out, int frames, const float* tts_in) {
  using namespace zss_daisy;

  if (!g_engine.ready) {
    std::memset(out, 0, frames * sizeof(float));
    return;
  }

  float vstart[kVibratoGroups], vend[kVibratoGroups], vpeak[kVibratoGroups],
      vfreq[kVibratoGroups];
  float epoch = 0.f;
  readvibratosab(&epoch, vstart, vend, vpeak, vfreq);

  float playraw = readctrl(off_main());
  float bgraw = readctrl(off_main() + 1);
  float ttsraw = readctrl(off_main() + 2);
  float volraw = readctrl(off_main() + kMainVolIdx);
  if (playraw != g_engine.cached_playraw || bgraw != g_engine.cached_bgraw) {
    if (g_engine.playvolprev <= 0.001f && playraw > 0.001f) {
      initmainchain(g_engine.sample_rate);
    }
    g_engine.playvolprev = playraw;
    g_engine.cached_playraw = playraw;
    g_engine.cached_bgraw = bgraw;
    g_engine.cached_playgain = playraw <= 0.001f ? 0.f : readplayvolume();
    g_engine.cached_bggain = readbgplayvolume();
  }
  if (ttsraw != g_engine.cached_ttsraw) {
    g_engine.cached_ttsraw = ttsraw;
    g_engine.cached_ttsgain = readttsvolume();
  }
  if (volraw != g_engine.cached_volraw) {
    g_engine.cached_volraw = volraw;
    g_engine.cached_drumgain = readdrumvolume();
  }

  syncplaygeneration();
  compactplayapplied();

  for (int f = 0; f < frames; ++f) {
    ++g_engine.sampleclock;
    applydueplayevents();
    updateplayvibratodepth(vstart, vend, vpeak);
    advanceplayvibratolfos(vfreq);

    for (int d = 0; d < kDrumCount; ++d) {
      const uint32_t strike = static_cast<uint32_t>(readctrl(off_drums() + d));
      if (strike > g_engine.drums[d].prev_strike) {
        retriggerdrum(d, readctrl(off_drums() + kDrumCount + d));
      }
      g_engine.drums[d].prev_strike = strike;
    }

    float play0 = 0.f, play1 = 0.f, bg = 0.f;
    for (int vi = 0; vi < kVoiceCount; ++vi) {
      float sample = processvoice(vi, vstart, vend, vpeak, vfreq);
      if (vi < 2) {
        play0 += sample;
      } else if (vi < kPlayVoiceCount) {
        play1 += sample;
      } else {
        bg += sample;
      }
    }

    float drums = drumsout();
    float playfx = applyfxgroup(play0, 0) + applyfxgroup(play1, 1);
    float bgfx = applyfxgroup(bg, 2);

    float ttssample = 0.f;
    if (tts_in != nullptr && g_engine.cached_ttsgain > 0.f) {
      ttssample = applyfxgroup(tts_in[f], 3) * g_engine.cached_ttsgain;
    }

    float drumonset =
        sidechaindrumonset(g_engine.drumsidechain * g_engine.cached_drumgain);
    float key = sidechainkey(bg * kVoiceOutGain * g_engine.cached_bggain,
                             ttssample, drumonset);
    if (readctrl(off_main() + kMainScKeyMuteIdx) > 0.5f) {
      key = 0.f;
    }
    sidechainupdate(key);
    float duck = sidechaingain();
    if (readctrl(off_main() + kMainScBypassIdx) > 0.5f) {
      duck = 1.f;
    }
    g_engine.debug_duck_gain = duck;

    float playbus = playfx * duck * kVoiceOutGain * g_engine.cached_playgain;
    float bgbus = bgfx * kVoiceOutGain * g_engine.cached_bggain;
    float drumbus = drums * kDrumBusGain * g_engine.cached_drumgain;
    float melodic = playbus + bgbus + ttssample;
    float dry = melodic + drumbus;
    g_engine.debug_dry_peak = std::fabs(dry);

    float comp = maincompressor(dry);
    // Part A: vibrato+chorus on program path (post-comp / pre-lim).
    float x = applyrazzlemodulation(comp);
    float postlim = g_engine.main_dcblock.Process(x);
    if (!std::isfinite(postlim)) {
      postlim = 0.f;
    }
    // Peak control: Daisy Limiter (SoftLimit @ 0.7); no makeup.
    if (readctrl(off_main() + kMainLimBypassIdx) <= 0.5f) {
      g_engine.main_limiter.ProcessBlock(&postlim, 1, 1.f);
    }
    // Master after lim; Part B hiss after master so #vol does not scale bed.
    float mastered = postlim * readmastervolume();
    float final = mastered + applyrazzlehiss() * kRazzleOutGain;
    out[f] = clampf(final, -1.f, 1.f);
  }
}

} // extern "C"

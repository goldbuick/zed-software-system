#include "egress/egressjob.h"

#include <algorithm>
#include <chrono>
#include <stdexcept>
#include <system_error>
#include <thread>
#include <tuple>

#include <reproc++/reproc.hpp>

#include "statuslog.h"

namespace mediapipe {

namespace {

using Clock = std::chrono::steady_clock;

const reproc::milliseconds IO_POLL_SLICE(5);
const reproc::milliseconds STOP_GRACE(3000);
const size_t AUDIO_FRAMES = 960;
const auto AUDIO_TICK = std::chrono::milliseconds(20);
// Pumps more than this far behind skip ahead instead of bursting.
const auto PUMP_MAX_LAG = std::chrono::milliseconds(200);

bool wouldblock(const std::error_code& ec) {
  return ec == std::errc::operation_would_block ||
         ec == std::errc::resource_unavailable_try_again;
}

int exitcode(int status) {
  if (status == reproc::signal::kill || status == reproc::signal::terminate) {
    return -1;
  }
  return status;
}

template <typename Duration>
void sleepuntil(Clock::time_point& next, Duration tick) {
  next += tick;
  const auto now = Clock::now();
  if (now - next > PUMP_MAX_LAG) {
    next = now;
  }
  std::this_thread::sleep_until(next);
}

bool writepcm(PcmSocket* socket, const uint8_t* data, size_t size,
              const std::atomic<bool>& stopping) {
  while (!stopping.load()) {
    if (socket->write(data, size)) {
      return true;
    }
    if (socket->destroyed()) {
      return false;
    }
    std::this_thread::sleep_for(std::chrono::milliseconds(1));
  }
  return false;
}

} // namespace

EgressJob::EgressJob(EgressJobOpts opts)
    : opts_(std::move(opts)), proc_(std::make_unique<reproc::process>()) {}

std::unique_ptr<EgressJob> EgressJob::start(EgressJobOpts opts) {
  std::unique_ptr<EgressJob> job(new EgressJob(std::move(opts)));
  std::vector<std::string> argv = {job->opts_.ffmpeg};
  argv.insert(argv.end(), job->opts_.args.begin(), job->opts_.args.end());
  reproc::options options;
  options.redirect.in.type = reproc::redirect::pipe;
  options.redirect.out.type = reproc::redirect::discard;
  options.redirect.err.type = reproc::redirect::pipe;
  options.nonblocking = true;
  const std::error_code started = job->proc_->start(argv, options);
  if (started) {
    throw std::runtime_error("spawn " + job->opts_.ffmpeg +
                             " failed: " + started.message());
  }
  job->io_ = std::thread([raw = job.get()]() { raw->ioloop(); });
  // Sockets connect after spawn: ffmpeg binds its listen inputs first.
  job->live_ = PcmSocket::connect(job->opts_.liveport);
  if (job->opts_.vodport > 0) {
    job->vod_ = PcmSocket::connect(job->opts_.vodport);
  }
  job->pumping_ = true;
  job->video_ = std::thread([raw = job.get()]() { raw->videoloop(); });
  job->audio_ = std::thread([raw = job.get()]() { raw->audioloop(); });
  return job;
}

EgressJob::~EgressJob() { stop(); }

void EgressJob::stop() {
  stopping_ = true;
  pumping_ = false;
  if (video_.joinable()) {
    video_.join();
  }
  if (audio_.joinable()) {
    audio_.join();
  }
  if (live_) {
    live_->end();
  }
  if (vod_) {
    vod_->end();
  }
  if (io_.joinable()) {
    io_.join();
  }
}

void EgressJob::videoloop() {
  const auto tick = std::chrono::duration_cast<Clock::duration>(
      std::chrono::duration<double>(1.0 / std::max(1, opts_.fps)));
  auto next = Clock::now();
  while (pumping_) {
    try {
      auto frame = opts_.composeframe();
      {
        std::lock_guard<std::mutex> lock(mailboxmu_);
        if (mailbox_) {
          ++dropped_;
        }
        mailbox_ = std::move(frame);
      }
    } catch (const std::exception& err) {
      tracejson({{"event", "egress:compose:error"}, {"error", err.what()}});
    }
    sleepuntil(next, tick);
  }
}

void EgressJob::audioloop() {
  std::vector<int16_t> live(AUDIO_FRAMES * 2);
  std::vector<int16_t> vod(AUDIO_FRAMES * 2);
  auto next = Clock::now();
  while (pumping_) {
    opts_.mixaudio(live.data(), vod_ ? vod.data() : nullptr, AUDIO_FRAMES);
    if (!writepcm(live_.get(), reinterpret_cast<const uint8_t*>(live.data()),
                  live.size() * sizeof(int16_t), stopping_)) {
      if (live_->destroyed()) {
        tracejson({{"event", "egress:pcm:gone"}, {"pipe", "live"}});
      }
      pumping_ = false;
      break;
    }
    if (vod_) {
      if (!writepcm(vod_.get(), reinterpret_cast<const uint8_t*>(vod.data()),
                    vod.size() * sizeof(int16_t), stopping_)) {
        if (vod_->destroyed()) {
          tracejson({{"event", "egress:pcm:gone"}, {"pipe", "vod"}});
        }
        pumping_ = false;
        break;
      }
    }
    sleepuntil(next, AUDIO_TICK);
  }
}

void EgressJob::ioloop() {
  std::shared_ptr<const std::vector<uint8_t>> writing;
  size_t offset = 0;
  bool inopen = true;
  bool erropen = true;
  bool exited = false;
  int code = -1;
  uint8_t buf[4096];
  while (!stopping_ && !exited) {
    if (inopen && !writing) {
      std::lock_guard<std::mutex> lock(mailboxmu_);
      writing = std::move(mailbox_);
      offset = 0;
    }
    const int interests = (inopen && writing ? reproc::event::in : 0) |
                          (erropen ? reproc::event::err : 0) |
                          reproc::event::exit;
    const auto [events, ec] = proc_->poll(interests, IO_POLL_SLICE);
    if (ec) {
      tracejson({{"event", "egress:poll:error"}, {"error", ec.message()}});
      break;
    }
    if (events & reproc::event::in) {
      while (writing && offset < writing->size()) {
        const auto [size, werr] =
            proc_->write(writing->data() + offset, writing->size() - offset);
        if (werr) {
          if (!wouldblock(werr)) {
            inopen = false;
            writing.reset();
          }
          break;
        }
        offset += size;
      }
      if (writing && offset >= writing->size()) {
        writing.reset();
      }
    }
    if (events & reproc::event::err) {
      while (true) {
        const auto [size, rerr] =
            proc_->read(reproc::stream::err, buf, sizeof(buf));
        if (rerr) {
          erropen = wouldblock(rerr);
          break;
        }
        if (size == 0) {
          break;
        }
        if (opts_.onstderr) {
          opts_.onstderr(std::string(reinterpret_cast<const char*>(buf), size));
        }
      }
    }
    if (events & reproc::event::exit) {
      const auto [status, waited] = proc_->wait(reproc::milliseconds(0));
      if (!waited) {
        exited = true;
        code = exitcode(status);
      }
    }
  }
  if (exited) {
    pumping_ = false;
    tracejson({{"event", "egress:exit"},
               {"code", code},
               {"dropped", dropped_.load()}});
    if (!stopping_ && opts_.onexit) {
      opts_.onexit(code);
    }
    return;
  }
  proc_->close(reproc::stream::in);
  proc_->terminate();
  auto [status, waited] = proc_->wait(STOP_GRACE);
  if (waited) {
    proc_->kill();
    std::tie(status, waited) = proc_->wait(reproc::infinite);
  }
  tracejson({{"event", "egress:stopped"},
             {"code", exitcode(status)},
             {"dropped", dropped_.load()}});
}

} // namespace mediapipe

#include "fetch/subprocess.h"

#include <chrono>
#include <cstdint>
#include <system_error>
#include <tuple>

#include <reproc++/reproc.hpp>

namespace mediapipe {

namespace {

using Clock = std::chrono::steady_clock;

const reproc::milliseconds POLL_SLICE(50);
const reproc::milliseconds STOP_GRACE(5000);

bool wouldblock(const std::error_code& ec) {
  return ec == std::errc::operation_would_block ||
         ec == std::errc::resource_unavailable_try_again;
}

// Reads everything currently buffered; false once the pipe is closed.
bool drainstream(reproc::process& proc, reproc::stream stream,
                 std::string& text, LineSplitter* lines) {
  uint8_t buf[4096];
  while (true) {
    const auto [size, ec] = proc.read(stream, buf, sizeof(buf));
    if (ec) {
      return wouldblock(ec);
    }
    if (size == 0) {
      return true;
    }
    text.append(reinterpret_cast<const char*>(buf), size);
    if (lines) {
      lines->feed(reinterpret_cast<const char*>(buf), size);
    }
  }
}

int exitcode(int status) {
  if (status == reproc::signal::kill || status == reproc::signal::terminate) {
    return -1;
  }
  return status;
}

} // namespace

void LineSplitter::feed(const char* data, size_t size) {
  for (size_t i = 0; i < size; ++i) {
    const char ch = data[i];
    if (ch == '\n' && lastcr_) {
      lastcr_ = false;
      continue;
    }
    lastcr_ = ch == '\r';
    if (ch == '\n' || ch == '\r') {
      if (online_) {
        online_(partial_);
      }
      partial_.clear();
      continue;
    }
    partial_ += ch;
  }
}

void LineSplitter::flush() {
  if (!partial_.empty() && online_) {
    online_(partial_);
  }
  partial_.clear();
  lastcr_ = false;
}

SubprocessResult runsubprocess(const SubprocessOpts& opts) {
  SubprocessResult result;
  reproc::options options;
  options.env.behavior = reproc::env::extend;
  options.env.extra = opts.env;
  options.working_directory = opts.cwd.empty() ? nullptr : opts.cwd.c_str();
  options.redirect.in.type = reproc::redirect::discard;
  options.redirect.out.type = reproc::redirect::pipe;
  options.redirect.err.type = reproc::redirect::pipe;
  options.nonblocking = true;
  options.stop = {{reproc::stop::terminate, STOP_GRACE},
                  {reproc::stop::kill, reproc::infinite},
                  {}};

  reproc::process proc;
  const std::error_code started = proc.start(opts.argv, options);
  if (started) {
    result.spawnerror = "spawn " + (opts.argv.empty() ? "" : opts.argv[0]) +
                        " failed: " + started.message();
    return result;
  }

  LineSplitter outlines(opts.onstdoutline);
  LineSplitter errlines(opts.onstderrline);
  bool outopen = true;
  bool erropen = true;
  const auto deadline =
      Clock::now() + std::chrono::milliseconds(opts.timeoutms);
  while (outopen || erropen) {
    if (opts.shouldstop && opts.shouldstop()) {
      result.stopped = true;
      break;
    }
    if (opts.timeoutms > 0 && Clock::now() >= deadline) {
      result.timedout = true;
      break;
    }
    const int interests =
        (outopen ? reproc::event::out : 0) | (erropen ? reproc::event::err : 0);
    const auto [events, ec] = proc.poll(interests, POLL_SLICE);
    if (ec) {
      break;
    }
    if (events & reproc::event::out) {
      outopen =
          drainstream(proc, reproc::stream::out, result.stdouttext, &outlines);
    }
    if (events & reproc::event::err) {
      erropen =
          drainstream(proc, reproc::stream::err, result.stderrtext, &errlines);
    }
  }

  if (result.stopped || result.timedout) {
    proc.terminate();
    auto [status, waited] = proc.wait(STOP_GRACE);
    if (waited) {
      proc.kill();
      std::tie(status, waited) = proc.wait(reproc::infinite);
    }
    result.code = -1;
    return result;
  }
  outlines.flush();
  errlines.flush();
  const auto [status, waited] = proc.wait(reproc::infinite);
  result.code = waited ? -1 : exitcode(status);
  return result;
}

} // namespace mediapipe

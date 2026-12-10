#include "egress/pcmsocket.h"

#include <chrono>
#include <cstring>
#include <stdexcept>
#include <thread>

#ifdef _WIN32
#include <winsock2.h>
#include <ws2tcpip.h>
#else
#include <arpa/inet.h>
#include <cerrno>
#include <fcntl.h>
#include <netinet/in.h>
#include <netinet/tcp.h>
#include <sys/socket.h>
#include <unistd.h>
#endif

namespace mediapipe {

namespace {

// pcmpipe.ts PCM_WRITE_MAX_QUEUED.
const size_t PCM_WRITE_MAX_QUEUED = 256 * 1024;
const int CONNECT_RETRY_MS = 40;

#ifdef _WIN32
using Fd = SOCKET;
const Fd BAD_FD = INVALID_SOCKET;

void netinit() {
  static const bool ready = []() {
    WSADATA data;
    if (WSAStartup(MAKEWORD(2, 2), &data) != 0) {
      throw std::runtime_error("WSAStartup failed");
    }
    return true;
  }();
  (void)ready;
}

void closefd(Fd fd) { closesocket(fd); }

std::string lasterror() {
  return "winsock error " + std::to_string(WSAGetLastError());
}

bool wouldblock() { return WSAGetLastError() == WSAEWOULDBLOCK; }

void setnonblocking(Fd fd) {
  u_long on = 1;
  ioctlsocket(fd, FIONBIO, &on);
}
#else
using Fd = int;
const Fd BAD_FD = -1;

void netinit() {}

void closefd(Fd fd) { ::close(fd); }

std::string lasterror() { return std::strerror(errno); }

bool wouldblock() { return errno == EAGAIN || errno == EWOULDBLOCK; }

void setnonblocking(Fd fd) {
  fcntl(fd, F_SETFL, fcntl(fd, F_GETFL, 0) | O_NONBLOCK);
}
#endif

sockaddr_in loopback(int port) {
  sockaddr_in addr{};
  addr.sin_family = AF_INET;
  addr.sin_port = htons(static_cast<uint16_t>(port));
  addr.sin_addr.s_addr = htonl(INADDR_LOOPBACK);
  return addr;
}

} // namespace

int getfreeport() {
  netinit();
  const Fd fd = ::socket(AF_INET, SOCK_STREAM, 0);
  if (fd == BAD_FD) {
    throw std::runtime_error("failed to allocate pcm port: " + lasterror());
  }
  sockaddr_in addr = loopback(0);
  socklen_t len = sizeof(addr);
  if (::bind(fd, reinterpret_cast<sockaddr*>(&addr), sizeof(addr)) != 0 ||
      ::getsockname(fd, reinterpret_cast<sockaddr*>(&addr), &len) != 0) {
    const std::string why = lasterror();
    closefd(fd);
    throw std::runtime_error("failed to allocate pcm port: " + why);
  }
  closefd(fd);
  return ntohs(addr.sin_port);
}

std::string tcplistenurl(int port) {
  return "tcp://127.0.0.1:" + std::to_string(port) + "?listen";
}

std::unique_ptr<PcmSocket> PcmSocket::connect(int port, int timeoutms) {
  netinit();
  const auto started = std::chrono::steady_clock::now();
  std::string lasterr = "not attempted";
  while (std::chrono::steady_clock::now() - started <
         std::chrono::milliseconds(timeoutms)) {
    const Fd fd = ::socket(AF_INET, SOCK_STREAM, 0);
    if (fd == BAD_FD) {
      throw std::runtime_error("pcm socket failed: " + lasterror());
    }
    sockaddr_in addr = loopback(port);
    if (::connect(fd, reinterpret_cast<sockaddr*>(&addr), sizeof(addr)) == 0) {
      int on = 1;
      setsockopt(fd, IPPROTO_TCP, TCP_NODELAY,
                 reinterpret_cast<const char*>(&on), sizeof(on));
#ifdef SO_NOSIGPIPE
      setsockopt(fd, SOL_SOCKET, SO_NOSIGPIPE, &on, sizeof(on));
#endif
      setnonblocking(fd);
      return std::unique_ptr<PcmSocket>(new PcmSocket(intptr_t(fd)));
    }
    lasterr = lasterror();
    closefd(fd);
    std::this_thread::sleep_for(std::chrono::milliseconds(CONNECT_RETRY_MS));
  }
  throw std::runtime_error("pcm connect timeout :" + std::to_string(port) +
                           ": " + lasterr);
}

PcmSocket::~PcmSocket() { end(); }

bool PcmSocket::destroyed() {
  std::lock_guard<std::mutex> lock(mu_);
  return fd_ == intptr_t(BAD_FD);
}

void PcmSocket::end() {
  std::lock_guard<std::mutex> lock(mu_);
  closelocked();
}

void PcmSocket::closelocked() {
  if (fd_ != intptr_t(BAD_FD)) {
    closefd(Fd(fd_));
    fd_ = intptr_t(BAD_FD);
  }
  pending_.clear();
}

void PcmSocket::flushlocked() {
  size_t sent = 0;
  while (sent < pending_.size()) {
#if defined(MSG_NOSIGNAL)
    const int flags = MSG_NOSIGNAL;
#else
    const int flags = 0;
#endif
    const auto n =
        ::send(Fd(fd_), reinterpret_cast<const char*>(pending_.data() + sent),
               static_cast<int>(pending_.size() - sent), flags);
    if (n > 0) {
      sent += size_t(n);
      continue;
    }
    if (n < 0 && wouldblock()) {
      break;
    }
    closelocked();
    return;
  }
  pending_.erase(pending_.begin(), pending_.begin() + std::ptrdiff_t(sent));
}

bool PcmSocket::write(const uint8_t* data, size_t size) {
  std::lock_guard<std::mutex> lock(mu_);
  if (fd_ == intptr_t(BAD_FD)) {
    return false;
  }
  flushlocked();
  if (fd_ == intptr_t(BAD_FD) || pending_.size() > PCM_WRITE_MAX_QUEUED) {
    return false;
  }
  pending_.insert(pending_.end(), data, data + size);
  flushlocked();
  return fd_ != intptr_t(BAD_FD);
}

} // namespace mediapipe

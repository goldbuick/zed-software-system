#include "egress/twitchingest.h"

#include <algorithm>
#include <chrono>
#include <cmath>
#include <cstdio>
#include <cstring>
#include <ctime>
#include <filesystem>
#include <string>
#include <thread>

#include <curl/curl.h>

#ifdef __APPLE__
#include <mach/mach.h>
#include <sys/sysctl.h>
#include <sys/utsname.h>

#include <glad/glad.h>

#include "media/glcontext.h"
#elif defined(_WIN32)
#include <windows.h>

#include <dxgi.h>
#else
#include <fstream>
#include <sys/sysinfo.h>
#include <sys/utsname.h>
#endif

#include "paths.h"
#include "statuslog.h"

namespace mediapipe {

namespace {

const long TWITCH_V3_TIMEOUT_MS = 12000;

std::string isonow() {
  const auto now = std::chrono::system_clock::now();
  const auto ms = std::chrono::duration_cast<std::chrono::milliseconds>(
                      now.time_since_epoch()) %
                  1000;
  const std::time_t t = std::chrono::system_clock::to_time_t(now);
  std::tm utc{};
#ifdef _WIN32
  gmtime_s(&utc, &t);
#else
  gmtime_r(&t, &utc);
#endif
  char buf[40];
  std::snprintf(buf, sizeof(buf), "%04d-%02d-%02dT%02d:%02d:%02d.%03dZ",
                utc.tm_year + 1900, utc.tm_mon + 1, utc.tm_mday, utc.tm_hour,
                utc.tm_min, utc.tm_sec, int(ms.count()));
  return buf;
}

#ifdef __APPLE__
std::string sysctlstring(const char* name) {
  size_t size = 0;
  if (sysctlbyname(name, nullptr, &size, nullptr, 0) != 0 || size == 0) {
    return "";
  }
  std::string out(size, '\0');
  if (sysctlbyname(name, out.data(), &size, nullptr, 0) != 0) {
    return "";
  }
  out.resize(std::strlen(out.c_str()));
  return out;
}

uint64_t sysctlu64(const char* name) {
  uint64_t value = 0;
  size_t size = sizeof(value);
  if (sysctlbyname(name, &value, &size, nullptr, 0) != 0) {
    return 0;
  }
  return value;
}
#endif

#ifdef _WIN32
std::string widetoutf8(const wchar_t* wide) {
  const int n =
      WideCharToMultiByte(CP_UTF8, 0, wide, -1, nullptr, 0, nullptr, nullptr);
  if (n <= 1) {
    return "";
  }
  std::string out(size_t(n - 1), '\0');
  WideCharToMultiByte(CP_UTF8, 0, wide, -1, out.data(), n, nullptr, nullptr);
  return out;
}

std::string regstring(const char* key, const char* value) {
  char buf[256];
  DWORD size = sizeof(buf);
  if (RegGetValueA(HKEY_LOCAL_MACHINE, key, value, RRF_RT_REG_SZ, nullptr, buf,
                   &size) != ERROR_SUCCESS) {
    return "";
  }
  return buf;
}

DWORD regdword(const char* key, const char* value) {
  DWORD out = 0;
  DWORD size = sizeof(out);
  if (RegGetValueA(HKEY_LOCAL_MACHINE, key, value, RRF_RT_REG_DWORD, nullptr,
                   &out, &size) != ERROR_SUCCESS) {
    return 0;
  }
  return out;
}
#endif

size_t collectbody(char* data, size_t size, size_t count, void* user) {
  static_cast<std::string*>(user)->append(data, size * count);
  return size * count;
}

TwitchNegotiated classicwith(const std::string& streamkey,
                             const std::string& detail) {
  return TwitchNegotiated{classicingest(streamkey), false, detail};
}

} // namespace

TwitchHostCaps readhostcaps() {
  TwitchHostCaps caps;
  const unsigned logical = std::max(1u, std::thread::hardware_concurrency());
  std::string cpuname;
  double speed = 0;
  std::string sysname;
  std::string release;
#ifdef __APPLE__
  cpuname = sysctlstring("machdep.cpu.brand_string");
  // libuv uv_cpu_info: arm64 Macs hide hw.cpufrequency; Node reports 2400.
  // Twitch v3 rejects speed 0 with an empty HTTP 400.
  const uint64_t hz = sysctlu64("hw.cpufrequency");
  speed = std::floor(double(hz ? hz : 2400000000ull) / 1e6);
  struct utsname uts {};
  uname(&uts);
  release = uts.release;
  sysname = "macOS";
  caps.totalmemory = double(sysctlu64("hw.memsize"));
  vm_statistics64_data_t vm{};
  mach_msg_type_number_t count = HOST_VM_INFO64_COUNT;
  if (host_statistics64(mach_host_self(), HOST_VM_INFO64,
                        reinterpret_cast<host_info64_t>(&vm),
                        &count) == KERN_SUCCESS) {
    caps.freememory = double(vm.free_count) * double(vm_page_size);
  }
#elif defined(_WIN32)
  const char* const CPU_KEY =
      "HARDWARE\\DESCRIPTION\\System\\CentralProcessor\\0";
  cpuname = regstring(CPU_KEY, "ProcessorNameString");
  speed = double(regdword(CPU_KEY, "~MHz"));
  sysname = "Windows";
  using RtlGetVersionFn = LONG(WINAPI*)(PRTL_OSVERSIONINFOW);
  RTL_OSVERSIONINFOW info{};
  info.dwOSVersionInfoSize = sizeof(info);
  const auto rtlgetversion =
      reinterpret_cast<RtlGetVersionFn>(reinterpret_cast<void*>(
          GetProcAddress(GetModuleHandleW(L"ntdll.dll"), "RtlGetVersion")));
  if (rtlgetversion && rtlgetversion(&info) == 0) {
    release = std::to_string(info.dwMajorVersion) + "." +
              std::to_string(info.dwMinorVersion) + "." +
              std::to_string(info.dwBuildNumber);
  }
  MEMORYSTATUSEX mem{};
  mem.dwLength = sizeof(mem);
  if (GlobalMemoryStatusEx(&mem)) {
    caps.totalmemory = double(mem.ullTotalPhys);
    caps.freememory = double(mem.ullAvailPhys);
  }
#else
  std::ifstream cpuinfo("/proc/cpuinfo");
  for (std::string line; std::getline(cpuinfo, line);) {
    if (line.rfind("model name", 0) == 0) {
      cpuname = line.substr(line.find(':') + 1);
      break;
    }
  }
  struct utsname uts {};
  uname(&uts);
  release = uts.release;
  sysname = "Linux";
  struct sysinfo si {};
  if (sysinfo(&si) == 0) {
    caps.totalmemory = double(si.totalram) * si.mem_unit;
    caps.freememory = double(si.freeram) * si.mem_unit;
  }
#endif
  cpuname = trim(cpuname);
  caps.cpu = {{"logical_cores", logical},
              {"name", cpuname.empty() ? "cpu" : cpuname},
              {"physical_cores", std::max(1.0, std::ceil(logical / 2.0))},
              {"speed", speed}};
#if defined(__aarch64__) || defined(_M_ARM64)
  const bool arm = true;
#else
  const bool arm = false;
#endif
  caps.system = {{"arm", arm},      {"arm_emulation", false},
                 {"bits", 64},      {"build", 0},
                 {"name", sysname}, {"release", release},
                 {"revision", "0"}, {"version", release}};
  return caps;
}

std::optional<TwitchGpuInfo> readgpuinfo() {
#ifdef __APPLE__
  try {
    GlContext gl;
    gl.makecurrent();
    const auto* renderer =
        reinterpret_cast<const char*>(glGetString(GL_RENDERER));
    const auto* vendor = reinterpret_cast<const char*>(glGetString(GL_VENDOR));
    TwitchGpuInfo gpu;
    gpu.name = trim(renderer ? renderer : "");
    const std::string vendorname = vendor ? vendor : "";
    if (vendorname.find("Apple") != std::string::npos) {
      gpu.vendorid = 0x106b;
    } else if (vendorname.find("NVIDIA") != std::string::npos) {
      gpu.vendorid = 0x10de;
    } else if (vendorname.find("AMD") != std::string::npos ||
               vendorname.find("ATI") != std::string::npos) {
      gpu.vendorid = 0x1002;
    } else if (vendorname.find("Intel") != std::string::npos) {
      gpu.vendorid = 0x8086;
    }
    gl.release();
    tracejson({{"event", "gpuinfo"},
               {"renderer", renderer ? renderer : "(null)"},
               {"vendor", vendorname},
               {"vendorid", gpu.vendorid}});
    if (gpu.name.empty()) {
      return std::nullopt;
    }
    return gpu;
  } catch (const std::exception& err) {
    tracejson({{"event", "gpuinfo:error"}, {"error", err.what()}});
    return std::nullopt;
  }
#elif defined(_WIN32)
  IDXGIFactory1* factory = nullptr;
  if (FAILED(CreateDXGIFactory1(__uuidof(IDXGIFactory1),
                                reinterpret_cast<void**>(&factory)))) {
    return std::nullopt;
  }
  std::optional<TwitchGpuInfo> out;
  IDXGIAdapter1* adapter = nullptr;
  if (SUCCEEDED(factory->EnumAdapters1(0, &adapter))) {
    DXGI_ADAPTER_DESC1 desc{};
    if (SUCCEEDED(adapter->GetDesc1(&desc))) {
      TwitchGpuInfo gpu;
      gpu.name = trim(widetoutf8(desc.Description));
      gpu.vendorid = desc.VendorId;
      gpu.deviceid = desc.DeviceId;
      LARGE_INTEGER umd{};
      if (SUCCEEDED(
              adapter->CheckInterfaceSupport(__uuidof(IDXGIDevice), &umd))) {
        const auto part = [&umd](int shift) {
          return std::to_string((umd.QuadPart >> shift) & 0xffff);
        };
        gpu.driverversion =
            part(48) + "." + part(32) + "." + part(16) + "." + part(0);
      }
      out = gpu;
    }
    adapter->Release();
  }
  factory->Release();
  return out;
#else
  return std::nullopt;
#endif
}

TwitchNegotiated fetchtwitchingest(const TwitchNegotiateOpts& opts) {
  if (!opts.gpu) {
    return classicwith(opts.streamkey,
                       "GPU info required for Twitch eRTMP negotiation");
  }
  const std::string body =
      buildtwitchv3configbody(opts, readhostcaps(), isonow()).dump();
  CURL* curl = curl_easy_init();
  if (!curl) {
    return classicwith(opts.streamkey,
                       "Twitch eRTMP negotiation failed: curl init failed");
  }
  std::string text;
  curl_slist* headers = nullptr;
  headers = curl_slist_append(headers, "Accept: application/json");
  headers = curl_slist_append(headers, "Content-Type: application/json");
  curl_easy_setopt(curl, CURLOPT_URL, TWITCH_V3_CONFIG_URL);
  curl_easy_setopt(curl, CURLOPT_HTTPHEADER, headers);
  curl_easy_setopt(curl, CURLOPT_POSTFIELDS, body.c_str());
  curl_easy_setopt(curl, CURLOPT_POSTFIELDSIZE, long(body.size()));
  curl_easy_setopt(curl, CURLOPT_TIMEOUT_MS, TWITCH_V3_TIMEOUT_MS);
  curl_easy_setopt(curl, CURLOPT_NOSIGNAL, 1L);
  curl_easy_setopt(curl, CURLOPT_WRITEFUNCTION, collectbody);
  curl_easy_setopt(curl, CURLOPT_WRITEDATA, &text);
#if !defined(_WIN32)
  // vcpkg OpenSSL has no system trust store of its own.
  for (const char* bundle :
       {"/etc/ssl/cert.pem", "/etc/ssl/certs/ca-certificates.crt"}) {
    std::error_code ec;
    if (std::filesystem::exists(bundle, ec)) {
      curl_easy_setopt(curl, CURLOPT_CAINFO, bundle);
      break;
    }
  }
#endif
  const CURLcode code = curl_easy_perform(curl);
  long status = 0;
  curl_easy_getinfo(curl, CURLINFO_RESPONSE_CODE, &status);
  curl_slist_free_all(headers);
  curl_easy_cleanup(curl);
  if (code != CURLE_OK) {
    return classicwith(opts.streamkey,
                       std::string("Twitch eRTMP negotiation failed: ") +
                           curl_easy_strerror(code));
  }
  const nlohmann::json json = nlohmann::json::parse(text, nullptr, false);
  if (json.is_discarded()) {
    return classicwith(opts.streamkey, "Twitch eRTMP negotiation HTTP " +
                                           std::to_string(status) +
                                           ": non-JSON body");
  }
  if (status < 200 || status >= 300) {
    std::string detail;
    if (json.is_object() && json.contains("status") &&
        json["status"].is_object()) {
      const auto& s = json["status"];
      if (s.contains("html_en_us") && s["html_en_us"].is_string()) {
        detail = trim(s["html_en_us"].get<std::string>());
      }
    }
    return classicwith(opts.streamkey, detail.empty()
                                           ? "Twitch eRTMP negotiation HTTP " +
                                                 std::to_string(status)
                                           : detail);
  }
  const TwitchNegotiated parsed = parsetwitchv3config(json, opts.vodtrackaudio);
  if (!parsed.enhanced) {
    return classicwith(opts.streamkey, parsed.error);
  }
  return TwitchNegotiated{parsed.url, true, ""};
}

} // namespace mediapipe

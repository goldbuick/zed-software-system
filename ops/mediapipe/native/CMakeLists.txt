cmake_minimum_required(VERSION 3.21)

project(mediapipe LANGUAGES CXX)

set(CMAKE_CXX_STANDARD 17)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_CXX_EXTENSIONS OFF)

find_package(ada CONFIG REQUIRED)
find_package(nlohmann_json CONFIG REQUIRED)
find_package(reproc++ CONFIG REQUIRED)
find_package(Threads REQUIRED)
find_package(CLI11 CONFIG REQUIRED)
find_package(doctest CONFIG REQUIRED)

add_library(mediapipecore STATIC
  src/paths.cpp
  src/store/destinations.cpp
  src/store/diskfile.cpp
  src/store/jsvalue.cpp
  src/store/peerid.cpp
  src/store/queue.cpp
  src/store/settings.cpp
  src/store/urlnormalize.cpp
  src/fetch/downloadmanager.cpp
  src/fetch/mediafiles.cpp
  src/fetch/subprocess.cpp
  src/fetch/ytdlpargs.cpp
  src/fetch/ytdlpoutput.cpp
  src/egress/rtmpargs.cpp
  src/egress/twitchv3.cpp
  src/peer/binarypack.cpp
  src/peer/chunker.cpp
  src/rpc/rpc.cpp
)
target_include_directories(mediapipecore PUBLIC ${CMAKE_CURRENT_SOURCE_DIR}/src)
target_link_libraries(mediapipecore PUBLIC nlohmann_json::nlohmann_json ada::ada
  reproc++ Threads::Threads)
if(MSVC)
  target_compile_options(mediapipecore PRIVATE /W4)
else()
  target_compile_options(mediapipecore PRIVATE -Wall -Wextra -Wpedantic)
endif()

add_executable(mediapipe src/main.cpp)
target_link_libraries(mediapipe PRIVATE mediapipecore CLI11::CLI11)

enable_testing()
add_executable(mediapipetests
  tests/testmain.cpp
  tests/test_binarypack.cpp
  tests/test_download.cpp
  tests/test_peerid.cpp
  tests/test_egress.cpp
  tests/test_store.cpp
  tests/test_rpc.cpp
  tests/test_urlnormalize.cpp
  tests/test_ytdlpargs.cpp
)
target_link_libraries(mediapipetests PRIVATE mediapipecore doctest::doctest)
target_compile_definitions(mediapipetests PRIVATE
  MEDIAPIPE_FIXTURES_DIR="${CMAKE_CURRENT_SOURCE_DIR}/tests/fixtures")
add_test(NAME mediapipetests COMMAND mediapipetests)

cmake_minimum_required(VERSION 3.21)
project(truman LANGUAGES CXX)

set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_AUTOMOC ON)
set(CMAKE_AUTORCC ON)
if(NOT CMAKE_BUILD_TYPE)
  set(CMAKE_BUILD_TYPE Release)
endif()

find_package(Qt6 REQUIRED COMPONENTS Core Gui GuiPrivate Network Qml Quick QuickControls2 DBus ShaderTools Test)

# The town itself: the Blood files of the website, built for this machine.
# Blood writes the header too, so the two can't disagree about a struct.
find_program(BLOOD blood REQUIRED)
get_filename_component(town_source ${CMAKE_SOURCE_DIR}/.. ABSOLUTE)
file(GLOB town_files CONFIGURE_DEPENDS ${town_source}/*.blood)
set(town_dir ${CMAKE_BINARY_DIR}/blood)
file(MAKE_DIRECTORY ${town_dir})
add_custom_command(
  OUTPUT ${town_dir}/town.a ${town_dir}/town.h
  COMMAND ${BLOOD} build truman.web.run --emit staticlib --lto full --emit-header ${town_dir}/town.h -o ${town_dir}/town.a
  WORKING_DIRECTORY ${town_source}
  DEPENDS ${town_files}
  VERBATIM)
add_custom_target(town DEPENDS ${town_dir}/town.a ${town_dir}/town.h)

# Everything but main.cpp, shared by the app and the tests, so each source
# compiles once and a new file in src/ needs no line here.
file(GLOB truman_sources CONFIGURE_DEPENDS src/*.cpp src/*.h)
list(REMOVE_ITEM truman_sources ${CMAKE_SOURCE_DIR}/src/main.cpp)
add_library(truman_core STATIC ${truman_sources})
add_dependencies(truman_core town)
target_include_directories(truman_core PUBLIC src ${town_dir})
target_link_libraries(truman_core PUBLIC
  Qt6::Core Qt6::Gui Qt6::GuiPrivate Qt6::Network Qt6::Qml Qt6::Quick Qt6::QuickControls2 Qt6::DBus ${town_dir}/town.a)
target_compile_options(truman_core PUBLIC -Wall -Wextra)

file(GLOB shaders RELATIVE ${CMAKE_SOURCE_DIR} CONFIGURE_DEPENDS src/shaders/*.vert src/shaders/*.frag)
qt_add_shaders(truman_core truman_shaders PREFIX / BASE src FILES ${shaders})
add_executable(truman src/main.cpp src/resources.qrc)
target_link_libraries(truman PRIVATE truman_core)

# The tests load the real Main.qml, so they carry the resources too.
enable_testing()
add_executable(truman_tests tests/truman_tests.cpp src/resources.qrc)
target_link_libraries(truman_tests PRIVATE truman_core Qt6::Test)
add_test(NAME truman_tests COMMAND truman_tests)
# The website's town and this one must be the same, person by person.
add_executable(town_sum tests/town_sum.cpp)
target_link_libraries(town_sum PRIVATE truman_core)
add_test(NAME same_town COMMAND node ${CMAKE_SOURCE_DIR}/tests/same_town.mjs $<TARGET_FILE:town_sum>)
set_tests_properties(truman_tests PROPERTIES ENVIRONMENT QT_QPA_PLATFORM=offscreen)

# `cmake --install build --prefix ~/.local` puts the app in the launcher
# before it is packaged; a package installs the same files under /usr.
include(GNUInstallDirs)
install(TARGETS truman RUNTIME DESTINATION ${CMAKE_INSTALL_BINDIR})
install(FILES share/truman.desktop DESTINATION ${CMAKE_INSTALL_DATADIR}/applications)
install(FILES share/truman.svg DESTINATION ${CMAKE_INSTALL_DATADIR}/icons/hicolor/scalable/apps)
install(FILES LICENSE DESTINATION ${CMAKE_INSTALL_DATADIR}/licenses/truman)

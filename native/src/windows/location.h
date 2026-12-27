#pragma once

#include <string>

// Since Windows 11 24H2, reading Wi-Fi networks needs the user's consent to
// share their location. Both functions return one of "allowed", "deniedByUser",
// "deniedBySystem", "promptRequired" or "unknown", and never throw. They block,
// so they run on a worker thread.

namespace location {

// Reads the current answer without asking.
std::string WifiAccess();

// Shows the Windows dialog if the user has not answered yet, and waits for it.
std::string RequestWifiAccess();

}  // namespace location

#pragma once

#include <windows.h>

#include <optional>
#include <stdexcept>
#include <string>
#include <vector>

// Thin wrappers over the Native Wifi API (wlanapi.dll). Every decision, such as
// which interface or profile to use, is made in src/windows/*.js.
//
// All text is UTF-8. SSIDs are hex, because they are bytes and not always text.
// Interfaces are identified by their GUID as text. All functions block, so they
// run on a worker thread, and throw WlanError on failure.

namespace wlan {

class WlanError : public std::runtime_error {
public:
    WlanError(std::string code, std::string operation, const std::string& message)
        : std::runtime_error(message), code(std::move(code)), operation(std::move(operation)) {}

    std::string code;
    std::string operation;
};

struct Interface {
    std::string id;
    std::string name;
    std::string description;
    bool connected = false;
    bool radioOn = true;
};

// One access point.
struct Bss {
    std::string ssid;
    std::string bssid;
    long rssi = 0;
    unsigned long quality = 0;
    unsigned long frequency = 0;  // MHz
    bool privacy = false;
    bool adhoc = false;
    std::string informationElements;  // hex, as broadcast by the access point
};

// One network as Windows would join it, with the name of its saved profile if any.
struct Network {
    std::string ssid;
    std::string profile;
    int auth = 0;    // DOT11_AUTH_ALGORITHM
    int cipher = 0;  // DOT11_CIPHER_ALGORITHM
    bool secured = false;
    bool adhoc = false;
};

struct Connection {
    std::string ssid;
    std::string bssid;
    unsigned long quality = 0;
    std::optional<long> rssi;
    std::optional<unsigned long> channel;
    unsigned long transmitRate = 0;  // kbit/s
    int auth = 0;
    int cipher = 0;
    bool secured = false;
    bool adhoc = false;
};

struct Profile {
    std::string name;
    std::string xml;  // empty if this user may not read it
};

struct ConnectOptions {
    std::string ssid;
    std::string profile;  // profile name, or profile XML if temporary
    bool temporary = false;
    bool adhoc = false;
};

std::vector<Interface> ListInterfaces();
void Scan(const std::vector<std::string>& interfaceIds);
std::vector<Bss> ListBss(const std::string& interfaceId);
std::vector<Network> ListNetworks(const std::string& interfaceId);
std::optional<Connection> CurrentConnection(const std::string& interfaceId);
void Connect(const std::string& interfaceId, const ConnectOptions& options);
void Disconnect(const std::string& interfaceId);
std::vector<Profile> ListProfiles(const std::string& interfaceId);
void SaveProfile(const std::string& interfaceId, const std::string& xml);
void DeleteProfile(const std::string& interfaceId, const std::string& name);

}  // namespace wlan

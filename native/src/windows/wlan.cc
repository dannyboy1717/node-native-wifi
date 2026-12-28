#include <winsock2.h>
#include <ws2ipdef.h>
#include <windows.h>
#include <iphlpapi.h>
#include <objbase.h>
#include <wlanapi.h>

#include "wlan.h"

#include <algorithm>
#include <chrono>
#include <condition_variable>
#include <cstdio>
#include <cstring>
#include <mutex>

#include "text.h"

namespace wlan {
namespace {

constexpr auto kScanTimeout = std::chrono::seconds(10);
constexpr auto kConnectTimeout = std::chrono::seconds(20);
constexpr auto kDisconnectTimeout = std::chrono::seconds(5);

template <typename T>
class WlanMemory {
public:
    WlanMemory() = default;
    ~WlanMemory() {
        if (ptr_) WlanFreeMemory(ptr_);
    }
    WlanMemory(const WlanMemory&) = delete;
    WlanMemory& operator=(const WlanMemory&) = delete;

    T** Out() { return &ptr_; }
    T* Get() const { return ptr_; }
    T* operator->() const { return ptr_; }

private:
    T* ptr_ = nullptr;
};

const char* CodeForError(DWORD error) {
    switch (error) {
        case ERROR_ACCESS_DENIED: return "WIFI_ACCESS_DENIED";
        case ERROR_SERVICE_NOT_ACTIVE: return "WIFI_NOT_AVAILABLE";
        default: return "WIFI_FAILED";
    }
}

[[noreturn]] void Fail(const char* operation, DWORD error) {
    const std::string message = error == ERROR_SERVICE_NOT_ACTIVE
                                    ? "The Windows Wi-Fi service (WLAN AutoConfig) is not running."
                                    : std::string(operation) + " failed: " + SystemErrorMessage(error);
    throw WlanError(CodeForError(error), operation, message);
}

void Check(const char* operation, DWORD error) {
    if (error != ERROR_SUCCESS) Fail(operation, error);
}

[[noreturn]] void FailWithReason(const char* operation, WLAN_REASON_CODE reason) {
    wchar_t text[512] = {};
    const std::string message = WlanReasonCodeToString(reason, 512, text, nullptr) == ERROR_SUCCESS && text[0] != L'\0'
                                    ? ToUtf8(text)
                                    : "Windows gave reason code " + std::to_string(reason) + ".";
    const bool isSecurity = reason >= WLAN_REASON_CODE_MSMSEC_BASE && reason <= WLAN_REASON_CODE_MSMSEC_END;
    const bool isMissing = reason == WLAN_REASON_CODE_NETWORK_NOT_AVAILABLE;
    throw WlanError(isSecurity ? "WIFI_AUTH_FAILED" : isMissing ? "WIFI_NOT_FOUND" : "WIFI_FAILED", operation, message);
}

// wlanapi.dll is delay-loaded, because Windows Server does not have it unless
// the Wireless LAN Service feature is installed. Calling into a missing one
// would crash the process, so every session checks this first.
void RequireWlanApi() {
    static const HMODULE library = LoadLibraryExW(L"wlanapi.dll", nullptr, LOAD_LIBRARY_SEARCH_SYSTEM32);
    if (!library) {
        throw WlanError("WIFI_NOT_AVAILABLE", "LoadLibrary",
                        "Windows has no Wi-Fi support installed (wlanapi.dll is missing). "
                        "On Windows Server, add the Wireless LAN Service feature.");
    }
}

struct AcmEvent {
    GUID interfaceGuid{};
    DWORD code = 0;
    DOT11_SSID ssid{};
    WLAN_REASON_CODE reason = WLAN_REASON_CODE_SUCCESS;
};

class AcmNotifications {
public:
    static void WINAPI Callback(PWLAN_NOTIFICATION_DATA data, PVOID context) {
        if (!data || !context || data->NotificationSource != WLAN_NOTIFICATION_SOURCE_ACM) return;

        AcmEvent event;
        event.interfaceGuid = data->InterfaceGuid;
        event.code = data->NotificationCode;

        switch (data->NotificationCode) {
            case wlan_notification_acm_scan_complete:
            case wlan_notification_acm_scan_fail:
            case wlan_notification_acm_disconnected:
                break;
            case wlan_notification_acm_connection_complete:
            case wlan_notification_acm_connection_attempt_fail:
                if (data->pData && data->dwDataSize >= sizeof(WLAN_CONNECTION_NOTIFICATION_DATA)) {
                    const auto* connection = static_cast<WLAN_CONNECTION_NOTIFICATION_DATA*>(data->pData);
                    event.ssid = connection->dot11Ssid;
                    event.reason = connection->wlanReasonCode;
                }
                break;
            default:
                return;
        }

        auto* self = static_cast<AcmNotifications*>(context);
        {
            std::lock_guard<std::mutex> lock(self->mutex_);
            self->events_.push_back(event);
        }
        self->changed_.notify_all();
    }

    template <typename Predicate>
    bool WaitFor(std::chrono::milliseconds timeout, Predicate isDone) {
        std::unique_lock<std::mutex> lock(mutex_);
        return changed_.wait_for(lock, timeout, [&] { return isDone(events_); });
    }

private:
    std::mutex mutex_;
    std::condition_variable changed_;
    std::vector<AcmEvent> events_;
};

class Session {
public:
    Session() {
        RequireWlanApi();
        DWORD negotiatedVersion = 0;
        Check("WlanOpenHandle", WlanOpenHandle(2, nullptr, &negotiatedVersion, &handle_));
    }
    Session(const Session&) = delete;
    Session& operator=(const Session&) = delete;

    // Callbacks are only guaranteed to have stopped once the handle is closed, so the handle must close
    // before notifications_ is destroyed; the destructor body runs before members are destroyed.
    ~Session() {
        if (subscribed_) {
            WlanRegisterNotification(handle_, WLAN_NOTIFICATION_SOURCE_NONE, TRUE, nullptr, nullptr, nullptr, nullptr);
        }
        WlanCloseHandle(handle_, nullptr);
    }

    void Subscribe() {
        Check("WlanRegisterNotification",
              WlanRegisterNotification(handle_, WLAN_NOTIFICATION_SOURCE_ACM, TRUE, &AcmNotifications::Callback,
                                       &notifications_, nullptr, nullptr));
        subscribed_ = true;
    }

    HANDLE Handle() const { return handle_; }
    AcmNotifications& Notifications() { return notifications_; }

private:
    AcmNotifications notifications_;
    HANDLE handle_ = nullptr;
    bool subscribed_ = false;
};

bool SameGuid(const GUID& a, const GUID& b) {
    return std::memcmp(&a, &b, sizeof(GUID)) == 0;
}

std::string GuidText(const GUID& guid) {
    wchar_t text[40] = {};
    StringFromGUID2(guid, text, 40);
    return ToUtf8(text);
}

GUID ParseGuid(const std::string& text) {
    GUID guid{};
    if (FAILED(IIDFromString(ToWide(text).c_str(), &guid))) {
        throw WlanError("WIFI_FAILED", "ParseGuid", "The interface id is not valid.");
    }
    return guid;
}

// The name shown in Windows, such as "Wi-Fi". It is also what netsh uses.
std::string InterfaceAlias(const GUID& guid) {
    NET_LUID luid{};
    wchar_t alias[257] = {};
    if (ConvertInterfaceGuidToLuid(&guid, &luid) != NO_ERROR) return {};
    if (ConvertInterfaceLuidToAlias(&luid, alias, 257) != NO_ERROR) return {};
    return ToUtf8(alias);
}

std::string SsidHex(const DOT11_SSID& ssid) {
    return ToHex(ssid.ucSSID, std::min<ULONG>(ssid.uSSIDLength, DOT11_SSID_MAX_LENGTH));
}

std::string FormatBssid(const DOT11_MAC_ADDRESS& mac) {
    char text[18];
    std::snprintf(text, sizeof(text), "%02x:%02x:%02x:%02x:%02x:%02x", mac[0], mac[1], mac[2], mac[3], mac[4], mac[5]);
    return text;
}

DOT11_SSID ParseSsid(const std::string& hex) {
    DOT11_SSID ssid{};
    if (hex.empty() || hex.size() % 2 != 0 || hex.size() > DOT11_SSID_MAX_LENGTH * 2) {
        throw WlanError("WIFI_FAILED", "ParseSsid", "The network name is not valid.");
    }
    for (size_t i = 0; i < hex.size(); i += 2) {
        ssid.ucSSID[ssid.uSSIDLength++] = static_cast<UCHAR>(std::stoul(hex.substr(i, 2), nullptr, 16));
    }
    return ssid;
}

template <typename T>
std::optional<T> QueryValue(HANDLE handle, const GUID& guid, WLAN_INTF_OPCODE opcode) {
    DWORD size = 0;
    WlanMemory<T> value;
    const DWORD error =
        WlanQueryInterface(handle, &guid, opcode, nullptr, &size, reinterpret_cast<PVOID*>(value.Out()), nullptr);
    if (error != ERROR_SUCCESS || !value.Get() || size < sizeof(T)) return std::nullopt;
    return *value.Get();
}

// An adapter can have several radios. It is off when all of them are, whether by a switch or in Windows.
bool IsRadioOn(HANDLE handle, const GUID& guid) {
    const auto state = QueryValue<WLAN_RADIO_STATE>(handle, guid, wlan_intf_opcode_radio_state);
    if (!state || state->dwNumberOfPhys == 0) return true;  // not known, so leave it to the next call
    const DWORD count = std::min<DWORD>(state->dwNumberOfPhys, WLAN_MAX_PHY_INDEX);
    return std::any_of(state->PhyRadioState, state->PhyRadioState + count, [](const WLAN_PHY_RADIO_STATE& radio) {
        return radio.dot11SoftwareRadioState != dot11_radio_state_off &&
               radio.dot11HardwareRadioState != dot11_radio_state_off;
    });
}

// Windows says "not supported" when automatic configuration is turned off for
// the adapter, because it then leaves finding networks to other software.
void CheckList(HANDLE handle, const GUID& guid, const char* operation, DWORD error) {
    if (error == ERROR_NOT_SUPPORTED) {
        const auto enabled = QueryValue<BOOL>(handle, guid, wlan_intf_opcode_autoconf_enabled);
        if (enabled && !*enabled) {
            const std::string alias = InterfaceAlias(guid);
            throw WlanError("WIFI_NOT_AVAILABLE", operation,
                            "Automatic configuration is turned off for the Wi-Fi adapter \"" + alias +
                                "\", so Windows does not list networks. An administrator can turn it on with: "
                                "netsh wlan set autoconfig enabled=yes interface=\"" + alias + "\"");
        }
    }
    Check(operation, error);
}

}  // namespace

std::vector<Interface> ListInterfaces() {
    Session session;
    WlanMemory<WLAN_INTERFACE_INFO_LIST> list;
    Check("WlanEnumInterfaces", WlanEnumInterfaces(session.Handle(), nullptr, list.Out()));

    std::vector<Interface> interfaces;
    for (DWORD i = 0; i < list->dwNumberOfItems; ++i) {
        const WLAN_INTERFACE_INFO& info = list->InterfaceInfo[i];
        interfaces.push_back({ GuidText(info.InterfaceGuid), InterfaceAlias(info.InterfaceGuid),
                               ToUtf8(info.strInterfaceDescription), info.isState == wlan_interface_state_connected,
                               IsRadioOn(session.Handle(), info.InterfaceGuid) });
    }
    return interfaces;
}

void Scan(const std::vector<std::string>& interfaceIds) {
    Session session;
    session.Subscribe();

    std::vector<GUID> scanning;
    for (const std::string& id : interfaceIds) {
        const GUID guid = ParseGuid(id);
        const DWORD error = WlanScan(session.Handle(), &guid, nullptr, nullptr, nullptr);
        if (error == ERROR_SUCCESS) scanning.push_back(guid);
        // Other failures, such as a busy adapter, still leave the results Windows already has.
        else if (error == ERROR_ACCESS_DENIED) Fail("WlanScan", error);
    }

    session.Notifications().WaitFor(kScanTimeout, [&](const std::vector<AcmEvent>& events) {
        return std::all_of(scanning.begin(), scanning.end(), [&](const GUID& guid) {
            return std::any_of(events.begin(), events.end(), [&](const AcmEvent& event) {
                return SameGuid(event.interfaceGuid, guid) &&
                       (event.code == wlan_notification_acm_scan_complete || event.code == wlan_notification_acm_scan_fail);
            });
        });
    });
}

std::vector<Bss> ListBss(const std::string& interfaceId) {
    const GUID guid = ParseGuid(interfaceId);
    Session session;
    WlanMemory<WLAN_BSS_LIST> list;
    CheckList(session.Handle(), guid, "WlanGetNetworkBssList",
              WlanGetNetworkBssList(session.Handle(), &guid, nullptr, dot11_BSS_type_any, FALSE, nullptr, list.Out()));

    std::vector<Bss> result;
    for (DWORD i = 0; i < list->dwNumberOfItems; ++i) {
        const WLAN_BSS_ENTRY& entry = list->wlanBssEntries[i];
        Bss bss;
        bss.ssid = SsidHex(entry.dot11Ssid);
        bss.bssid = FormatBssid(entry.dot11Bssid);
        bss.rssi = entry.lRssi;
        bss.quality = entry.uLinkQuality;
        bss.frequency = entry.ulChCenterFrequency / 1000;
        bss.privacy = (entry.usCapabilityInformation & 0x0010) != 0;
        bss.adhoc = entry.dot11BssType == dot11_BSS_type_independent;
        // The offset counts from the start of this entry.
        bss.informationElements = ToHex(reinterpret_cast<const unsigned char*>(&entry) + entry.ulIeOffset, entry.ulIeSize);
        result.push_back(std::move(bss));
    }
    return result;
}

std::vector<Network> ListNetworks(const std::string& interfaceId) {
    const GUID guid = ParseGuid(interfaceId);
    Session session;
    WlanMemory<WLAN_AVAILABLE_NETWORK_LIST> list;
    // Includes hidden networks that are saved, whether or not they are in range.
    CheckList(session.Handle(), guid, "WlanGetAvailableNetworkList",
              WlanGetAvailableNetworkList(session.Handle(), &guid, WLAN_AVAILABLE_NETWORK_INCLUDE_ALL_MANUAL_HIDDEN_PROFILES,
                                          nullptr, list.Out()));

    std::vector<Network> result;
    for (DWORD i = 0; i < list->dwNumberOfItems; ++i) {
        const WLAN_AVAILABLE_NETWORK& entry = list->Network[i];
        Network network;
        network.ssid = SsidHex(entry.dot11Ssid);
        if (entry.dwFlags & WLAN_AVAILABLE_NETWORK_HAS_PROFILE) network.profile = ToUtf8(entry.strProfileName);
        network.auth = static_cast<int>(entry.dot11DefaultAuthAlgorithm);
        network.cipher = static_cast<int>(entry.dot11DefaultCipherAlgorithm);
        network.secured = entry.bSecurityEnabled != FALSE;
        network.adhoc = entry.dot11BssType == dot11_BSS_type_independent;
        result.push_back(std::move(network));
    }
    return result;
}

std::optional<Connection> CurrentConnection(const std::string& interfaceId) {
    const GUID guid = ParseGuid(interfaceId);
    Session session;
    DWORD size = 0;
    WlanMemory<WLAN_CONNECTION_ATTRIBUTES> attributes;
    const DWORD error =
        WlanQueryInterface(session.Handle(), &guid, wlan_intf_opcode_current_connection, nullptr, &size,
                           reinterpret_cast<PVOID*>(attributes.Out()), nullptr);
    // This is how Windows says "not connected".
    if (error == ERROR_INVALID_STATE) return std::nullopt;
    Check("WlanQueryInterface", error);
    if (attributes->isState != wlan_interface_state_connected) return std::nullopt;

    const WLAN_ASSOCIATION_ATTRIBUTES& association = attributes->wlanAssociationAttributes;
    const WLAN_SECURITY_ATTRIBUTES& security = attributes->wlanSecurityAttributes;
    Connection connection;
    connection.ssid = SsidHex(association.dot11Ssid);
    connection.bssid = FormatBssid(association.dot11Bssid);
    connection.quality = association.wlanSignalQuality;
    connection.rssi = QueryValue<LONG>(session.Handle(), guid, wlan_intf_opcode_rssi);
    connection.channel = QueryValue<ULONG>(session.Handle(), guid, wlan_intf_opcode_channel_number);
    connection.transmitRate = association.ulTxRate;
    connection.auth = static_cast<int>(security.dot11AuthAlgorithm);
    connection.cipher = static_cast<int>(security.dot11CipherAlgorithm);
    connection.secured = security.bSecurityEnabled != FALSE;
    connection.adhoc = association.dot11BssType == dot11_BSS_type_independent;
    return connection;
}

void Connect(const std::string& interfaceId, const ConnectOptions& options) {
    const GUID guid = ParseGuid(interfaceId);
    DOT11_SSID ssid = ParseSsid(options.ssid);
    const std::wstring profile = ToWide(options.profile);

    Session session;
    session.Subscribe();

    WLAN_CONNECTION_PARAMETERS parameters{};
    parameters.wlanConnectionMode =
        options.temporary ? wlan_connection_mode_temporary_profile : wlan_connection_mode_profile;
    parameters.strProfile = profile.c_str();
    parameters.pDot11Ssid = options.temporary ? &ssid : nullptr;
    parameters.dot11BssType = options.adhoc ? dot11_BSS_type_independent : dot11_BSS_type_infrastructure;
    Check("WlanConnect", WlanConnect(session.Handle(), &guid, &parameters, nullptr));

    AcmEvent outcome;
    const bool finished = session.Notifications().WaitFor(kConnectTimeout, [&](const std::vector<AcmEvent>& events) {
        const auto result = std::find_if(events.begin(), events.end(), [&](const AcmEvent& event) {
            return (event.code == wlan_notification_acm_connection_complete ||
                    event.code == wlan_notification_acm_connection_attempt_fail) &&
                   SameGuid(event.interfaceGuid, guid) && SsidHex(event.ssid) == SsidHex(ssid);
        });
        if (result == events.end()) return false;
        outcome = *result;
        return true;
    });

    if (!finished) {
        // Windows would go on trying, and could still connect after this has failed.
        WlanDisconnect(session.Handle(), &guid, nullptr);
        throw WlanError("WIFI_TIMEOUT", "WlanConnect", "Timed out waiting for the Wi-Fi connection to complete.");
    }
    if (outcome.code != wlan_notification_acm_connection_complete || outcome.reason != WLAN_REASON_CODE_SUCCESS) {
        FailWithReason("WlanConnect", outcome.reason);
    }
}

void Disconnect(const std::string& interfaceId) {
    const GUID guid = ParseGuid(interfaceId);
    Session session;
    session.Subscribe();
    Check("WlanDisconnect", WlanDisconnect(session.Handle(), &guid, nullptr));
    session.Notifications().WaitFor(kDisconnectTimeout, [&](const std::vector<AcmEvent>& events) {
        return std::any_of(events.begin(), events.end(), [&](const AcmEvent& event) {
            return event.code == wlan_notification_acm_disconnected && SameGuid(event.interfaceGuid, guid);
        });
    });
}

std::vector<Profile> ListProfiles(const std::string& interfaceId) {
    const GUID guid = ParseGuid(interfaceId);
    Session session;
    WlanMemory<WLAN_PROFILE_INFO_LIST> list;
    Check("WlanGetProfileList", WlanGetProfileList(session.Handle(), &guid, nullptr, list.Out()));

    std::vector<Profile> profiles;
    for (DWORD i = 0; i < list->dwNumberOfItems; ++i) {
        const wchar_t* name = list->ProfileInfo[i].strProfileName;
        WlanMemory<WCHAR> xml;
        DWORD flags = 0;  // without WLAN_PROFILE_GET_PLAINTEXT_KEY the password stays encrypted
        const DWORD error = WlanGetProfile(session.Handle(), &guid, name, nullptr, xml.Out(), &flags, nullptr);
        profiles.push_back({ ToUtf8(name), error == ERROR_SUCCESS && xml.Get() ? ToUtf8(xml.Get()) : "" });
    }
    return profiles;
}

void SaveProfile(const std::string& interfaceId, const std::string& xml) {
    const GUID guid = ParseGuid(interfaceId);
    Session session;
    WLAN_REASON_CODE reason = WLAN_REASON_CODE_SUCCESS;
    const DWORD error =
        WlanSetProfile(session.Handle(), &guid, 0, ToWide(xml).c_str(), nullptr, TRUE, nullptr, &reason);
    if (error == ERROR_BAD_PROFILE) FailWithReason("WlanSetProfile", reason);
    Check("WlanSetProfile", error);
}

void DeleteProfile(const std::string& interfaceId, const std::string& name) {
    const GUID guid = ParseGuid(interfaceId);
    Session session;
    Check("WlanDeleteProfile", WlanDeleteProfile(session.Handle(), &guid, ToWide(name).c_str(), nullptr));
}

}  // namespace wlan

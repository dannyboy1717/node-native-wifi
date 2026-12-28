#include <windows.h>
#include <objbase.h>

#include <winrt/Windows.Devices.WiFi.h>
#include <winrt/Windows.Foundation.h>
#include <winrt/Windows.Security.Authorization.AppCapabilityAccess.h>

#include "location.h"

#include <chrono>

namespace location {
namespace {

using winrt::Windows::Devices::WiFi::WiFiAccessStatus;
using winrt::Windows::Devices::WiFi::WiFiAdapter;
using winrt::Windows::Foundation::AsyncStatus;
using winrt::Windows::Security::Authorization::AppCapabilityAccess::AppCapability;
using winrt::Windows::Security::Authorization::AppCapabilityAccess::AppCapabilityAccessStatus;

constexpr auto kAnswerTimeout = std::chrono::seconds(60);

// Lets every worker thread use WinRT, for as long as the process runs. C++/WinRT
// keeps pointers to the classes it has used, and closing the last apartment
// unloads the code behind them: the next call would crash.
void KeepWinRtLoaded() {
    static const HRESULT result = [] {
        CO_MTA_USAGE_COOKIE cookie = nullptr;
        return CoIncrementMTAUsage(&cookie);
    }();
    (void)result;
}

}  // namespace

std::string WifiAccess() {
    KeepWinRtLoaded();
    try {
        switch (AppCapability::Create(L"wiFiControl").CheckAccess()) {
            case AppCapabilityAccessStatus::Allowed: return "allowed";
            case AppCapabilityAccessStatus::DeniedByUser: return "deniedByUser";
            case AppCapabilityAccessStatus::DeniedBySystem: return "deniedBySystem";
            case AppCapabilityAccessStatus::UserPromptRequired: return "promptRequired";
            default: return "unknown";
        }
    } catch (...) {
        // Older Windows versions do not have this class.
        return "unknown";
    }
}

std::string RequestWifiAccess() {
    KeepWinRtLoaded();
    try {
        auto request = WiFiAdapter::RequestAccessAsync();
        if (request.wait_for(kAnswerTimeout) != AsyncStatus::Completed) {
            request.Cancel();
            return "promptRequired";
        }
        switch (request.GetResults()) {
            case WiFiAccessStatus::Allowed: return "allowed";
            case WiFiAccessStatus::DeniedByUser: return "deniedByUser";
            case WiFiAccessStatus::DeniedBySystem: return "deniedBySystem";
            default: return "unknown";
        }
    } catch (...) {
        return "unknown";
    }
}

}  // namespace location

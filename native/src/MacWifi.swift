import Foundation
import CoreWLAN

@objc public class MacWifi: NSObject {
    @objc public static func scan(iface: String?) throws -> NSArray {
        let client = CWWiFiClient.shared()
        let interface: CWInterface?

        if let ifaceName = iface, !ifaceName.isEmpty {
            interface = client.interface(withName: ifaceName)
        } else {
            interface = client.interface()
        }

        guard let wifiInterface = interface else {
            throw NSError(
                domain: "MacWifi", code: 1,
                userInfo: [NSLocalizedDescriptionKey: "No Wi-Fi interface available"]
            )
        }

        let networks = try wifiInterface.scanForNetworks(withSSID: nil)
        return networks.map { net -> NSDictionary in
            [
                "ssid": net.ssid ?? NSNull(),
                "bssid": net.bssid ?? NSNull(),
                "rssi": net.rssiValue,
                "noise": net.noiseMeasurement,
                "channelNumber": net.wlanChannel?.channelNumber ?? NSNull(),
                "channelBand": bandString(net.wlanChannel?.channelBand),
                "security": securityList(net)
            ]
        } as NSArray
    }

    private static func bandString(_ band: CWChannelBand?) -> String {
        guard let band = band else { return "unknown" }
        switch band {
        case .band2GHz: return "2GHz"
        case .band5GHz: return "5GHz"
        case .band6GHz: return "6GHz"
        default: return "unknown"
        }
    }

    private static func securityList(_ net: CWNetwork) -> [String] {
        let modes: [(CWSecurity, String)] = [
            (.none, "none"),
            (.WEP, "WEP"),
            (.wpaPersonal, "WPA"),
            (.wpaPersonalMixed, "WPA/WPA2"),
            (.wpa2Personal, "WPA2"),
            (.wpa3Personal, "WPA3"),
            (.wpa3Transition, "WPA3-Transition"),
            (.wpaEnterprise, "WPA-Enterprise"),
            (.wpaEnterpriseMixed, "WPA/WPA2-Enterprise"),
            (.wpa2Enterprise, "WPA2-Enterprise"),
            (.wpa3Enterprise, "WPA3-Enterprise"),
            (.dynamicWEP, "Dynamic-WEP")
        ]
        return modes.compactMap { net.supportsSecurity($0.0) ? $0.1 : nil }
    }
}

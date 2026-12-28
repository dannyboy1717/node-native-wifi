#include <napi.h>

#include <functional>
#include <optional>
#include <string>
#include <type_traits>
#include <utility>
#include <vector>

#include "location.h"
#include "wlan.h"

namespace {

Napi::Value ToJs(Napi::Env env, const std::string& value) {
    return Napi::String::New(env, value);
}

Napi::Value ToJs(Napi::Env env, const wlan::Interface& value) {
    Napi::Object object = Napi::Object::New(env);
    object.Set("id", value.id);
    object.Set("name", value.name);
    object.Set("description", value.description);
    object.Set("connected", Napi::Boolean::New(env, value.connected));
    object.Set("radioOn", Napi::Boolean::New(env, value.radioOn));
    return object;
}

Napi::Value ToJs(Napi::Env env, const wlan::Bss& value) {
    Napi::Object object = Napi::Object::New(env);
    object.Set("ssid", value.ssid);
    object.Set("bssid", value.bssid);
    object.Set("rssi", Napi::Number::New(env, value.rssi));
    object.Set("quality", Napi::Number::New(env, value.quality));
    object.Set("frequency", Napi::Number::New(env, value.frequency));
    object.Set("privacy", Napi::Boolean::New(env, value.privacy));
    object.Set("adhoc", Napi::Boolean::New(env, value.adhoc));
    object.Set("informationElements", value.informationElements);
    return object;
}

Napi::Value ToJs(Napi::Env env, const wlan::Network& value) {
    Napi::Object object = Napi::Object::New(env);
    object.Set("ssid", value.ssid);
    object.Set("profile", value.profile);
    object.Set("auth", Napi::Number::New(env, value.auth));
    object.Set("cipher", Napi::Number::New(env, value.cipher));
    object.Set("secured", Napi::Boolean::New(env, value.secured));
    object.Set("adhoc", Napi::Boolean::New(env, value.adhoc));
    return object;
}

Napi::Value ToJs(Napi::Env env, const wlan::Profile& value) {
    Napi::Object object = Napi::Object::New(env);
    object.Set("name", value.name);
    object.Set("xml", value.xml);
    return object;
}

Napi::Value ToJs(Napi::Env env, const std::optional<wlan::Connection>& value) {
    if (!value) return env.Null();
    Napi::Object object = Napi::Object::New(env);
    object.Set("ssid", value->ssid);
    object.Set("bssid", value->bssid);
    object.Set("quality", Napi::Number::New(env, value->quality));
    if (value->rssi) object.Set("rssi", Napi::Number::New(env, *value->rssi));
    if (value->channel) object.Set("channel", Napi::Number::New(env, *value->channel));
    object.Set("transmitRate", Napi::Number::New(env, value->transmitRate));
    object.Set("auth", Napi::Number::New(env, value->auth));
    object.Set("cipher", Napi::Number::New(env, value->cipher));
    object.Set("secured", Napi::Boolean::New(env, value->secured));
    object.Set("adhoc", Napi::Boolean::New(env, value->adhoc));
    return object;
}

template <typename T>
Napi::Value ToJs(Napi::Env env, const std::vector<T>& values) {
    Napi::Array array = Napi::Array::New(env, values.size());
    for (size_t i = 0; i < values.size(); ++i) array.Set(static_cast<uint32_t>(i), ToJs(env, values[i]));
    return array;
}

struct Nothing {};

Napi::Value ToJs(Napi::Env env, const Nothing&) {
    return env.Undefined();
}

// Runs blocking work on a worker thread and settles a promise with its result.
template <typename T>
class PromiseWorker : public Napi::AsyncWorker {
public:
    PromiseWorker(Napi::Env env, std::function<T()> work)
        : Napi::AsyncWorker(env), deferred_(Napi::Promise::Deferred::New(env)), work_(std::move(work)) {}

    Napi::Promise Promise() const { return deferred_.Promise(); }

    void Execute() override {
        try {
            result_ = work_();
        } catch (const wlan::WlanError& error) {
            code_ = error.code;
            operation_ = error.operation;
            SetError(error.what());
        } catch (const std::exception& error) {
            SetError(error.what());
        }
    }

    void OnOK() override { deferred_.Resolve(ToJs(Env(), result_)); }

    void OnError(const Napi::Error& error) override {
        if (!code_.empty()) {
            error.Value().Set("code", Napi::String::New(Env(), code_));
            error.Value().Set("operation", Napi::String::New(Env(), operation_));
        }
        deferred_.Reject(error.Value());
    }

private:
    Napi::Promise::Deferred deferred_;
    std::function<T()> work_;
    T result_{};
    std::string code_;
    std::string operation_;
};

template <typename Work>
Napi::Value Run(const Napi::CallbackInfo& info, Work work) {
    using Result = std::invoke_result_t<Work>;
    if constexpr (std::is_void_v<Result>) {
        return Run(info, [work = std::move(work)] {
            work();
            return Nothing{};
        });
    } else {
        auto* worker = new PromiseWorker<Result>(info.Env(), std::move(work));
        Napi::Promise promise = worker->Promise();
        worker->Queue();
        return promise;
    }
}

std::string Text(const Napi::CallbackInfo& info, size_t index) {
    if (index >= info.Length() || !info[index].IsString()) {
        throw Napi::TypeError::New(info.Env(), "Argument " + std::to_string(index + 1) + " must be a string");
    }
    return info[index].As<Napi::String>().Utf8Value();
}

Napi::Value Interfaces(const Napi::CallbackInfo& info) {
    return Run(info, wlan::ListInterfaces);
}

Napi::Value Scan(const Napi::CallbackInfo& info) {
    if (info.Length() < 1 || !info[0].IsArray()) {
        throw Napi::TypeError::New(info.Env(), "Argument 1 must be an array of interface ids");
    }
    const Napi::Array values = info[0].As<Napi::Array>();
    std::vector<std::string> ids;
    for (uint32_t i = 0; i < values.Length(); ++i) ids.push_back(values.Get(i).ToString().Utf8Value());
    return Run(info, [ids] { wlan::Scan(ids); });
}

Napi::Value BssList(const Napi::CallbackInfo& info) {
    return Run(info, [id = Text(info, 0)] { return wlan::ListBss(id); });
}

Napi::Value Networks(const Napi::CallbackInfo& info) {
    return Run(info, [id = Text(info, 0)] { return wlan::ListNetworks(id); });
}

Napi::Value CurrentConnection(const Napi::CallbackInfo& info) {
    return Run(info, [id = Text(info, 0)] { return wlan::CurrentConnection(id); });
}

Napi::Value Connect(const Napi::CallbackInfo& info) {
    const std::string id = Text(info, 0);
    if (info.Length() < 2 || !info[1].IsObject()) {
        throw Napi::TypeError::New(info.Env(), "Argument 2 must be an object");
    }
    const Napi::Object values = info[1].As<Napi::Object>();
    wlan::ConnectOptions options;
    options.ssid = values.Get("ssid").ToString().Utf8Value();
    options.profile = values.Get("profile").ToString().Utf8Value();
    options.temporary = values.Get("temporary").ToBoolean().Value();
    options.adhoc = values.Get("adhoc").ToBoolean().Value();
    return Run(info, [id, options] { wlan::Connect(id, options); });
}

Napi::Value Disconnect(const Napi::CallbackInfo& info) {
    return Run(info, [id = Text(info, 0)] { wlan::Disconnect(id); });
}

Napi::Value Profiles(const Napi::CallbackInfo& info) {
    return Run(info, [id = Text(info, 0)] { return wlan::ListProfiles(id); });
}

Napi::Value SaveProfile(const Napi::CallbackInfo& info) {
    return Run(info, [id = Text(info, 0), xml = Text(info, 1)] { wlan::SaveProfile(id, xml); });
}

Napi::Value DeleteProfile(const Napi::CallbackInfo& info) {
    return Run(info, [id = Text(info, 0), name = Text(info, 1)] { wlan::DeleteProfile(id, name); });
}

Napi::Value WifiAccess(const Napi::CallbackInfo& info) {
    return Run(info, location::WifiAccess);
}

Napi::Value RequestWifiAccess(const Napi::CallbackInfo& info) {
    return Run(info, location::RequestWifiAccess);
}

Napi::Object Init(Napi::Env env, Napi::Object exports) {
    exports.Set("interfaces", Napi::Function::New(env, Interfaces));
    exports.Set("scan", Napi::Function::New(env, Scan));
    exports.Set("bssList", Napi::Function::New(env, BssList));
    exports.Set("networks", Napi::Function::New(env, Networks));
    exports.Set("currentConnection", Napi::Function::New(env, CurrentConnection));
    exports.Set("connect", Napi::Function::New(env, Connect));
    exports.Set("disconnect", Napi::Function::New(env, Disconnect));
    exports.Set("profiles", Napi::Function::New(env, Profiles));
    exports.Set("saveProfile", Napi::Function::New(env, SaveProfile));
    exports.Set("deleteProfile", Napi::Function::New(env, DeleteProfile));
    exports.Set("wifiAccess", Napi::Function::New(env, WifiAccess));
    exports.Set("requestWifiAccess", Napi::Function::New(env, RequestWifiAccess));
    return exports;
}

}  // namespace

NODE_API_MODULE(node_wlanapi, Init)

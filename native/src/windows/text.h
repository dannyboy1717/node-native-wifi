#pragma once

#include <windows.h>

#include <string>
#include <string_view>

std::string ToUtf8(std::wstring_view text);
std::wstring ToWide(std::string_view text);
std::string ToHex(const unsigned char* data, size_t size);
std::string SystemErrorMessage(DWORD error);

// Offline only. Input is a mono float32 LE test vector. No sound devices.
#include "NAM/get_dsp.h"
#include <filesystem>
#include <fstream>
#include <cmath>
#include <iostream>
int wmain(int argc, wchar_t** argv) try {
    if (argc != 4) return 1;
    auto model = nam::get_dsp(std::filesystem::path(argv[1]));
    const double rate = model->GetExpectedSampleRate();
    if ((rate > 0 && rate != 48000) || model->NumInputChannels() != 1 ||
        model->NumOutputChannels() != 1) return 2;
    model->Reset(48000, 256);
    std::ifstream src(std::filesystem::path(argv[2]), std::ios::binary);
    std::ofstream dst(std::filesystem::path(argv[3]), std::ios::binary);
    if (!src || !dst) return 3;
    float x[256], y[256], *in=x, *out=y;
    while (src.read(reinterpret_cast<char*>(x), sizeof(x)) || src.gcount()) {
        int n = int(src.gcount() / sizeof(float));
        if (src.gcount() % sizeof(float)) return 4;
        model->process(&in, &out, n);
        for (int i=0; i<n; ++i) if (!std::isfinite(y[i])) return 5;
        dst.write(reinterpret_cast<char*>(y), n*sizeof(float));
    }
    dst.close();
    return src.eof() && dst ? 0 : 6;
} catch (const std::exception& e) { std::cerr << e.what(); return 7; }

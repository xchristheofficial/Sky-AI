// Small one-request, CPU-only text generator for the Sky AI server function.
// Linked against llama.cpp (b5382); prompts enter via stdin, never via a shell.
#include "llama.h"
#include <algorithm>
#include <cstdio>
#include <cstdlib>
#include <iostream>
#include <iterator>
#include <string>
#include <vector>

int main(int argc, char** argv) {
    if (argc != 4) return 1;
    const int maxTokens = std::clamp(std::atoi(argv[2]), 32, 1280);
    const float temperature = std::clamp(float(std::atof(argv[3])), 0.05f, 1.0f);
    const std::string prompt((std::istreambuf_iterator<char>(std::cin)), std::istreambuf_iterator<char>());
    if (prompt.empty() || prompt.size() > 65536) return 2;
    llama_log_set([](enum ggml_log_level, const char*, void*) {}, nullptr);
    llama_backend_init();
    auto options = llama_model_default_params();
    options.n_gpu_layers = 0;
    options.use_mmap = true;
    auto* model = llama_model_load_from_file(argv[1], options);
    if (!model) return 3;
    auto* vocab = llama_model_get_vocab(model);
    int count = -llama_tokenize(vocab, prompt.c_str(), prompt.size(), nullptr, 0, false, true);
    if (count <= 0) return 4;
    std::vector<llama_token> tokens(count);
    if (llama_tokenize(vocab, prompt.c_str(), prompt.size(), tokens.data(), count, false, true) < 0) return 5;
    // Bound CPU work even for dense source code and documents. Keep the system prompt and the latest turns.
    if (tokens.size() > 3072) tokens.erase(tokens.begin() + 192, tokens.end() - 2880);
    auto settings = llama_context_default_params();
    settings.n_ctx = tokens.size() + maxTokens + 4;
    settings.n_batch = 256;
    settings.n_ubatch = 256;
    settings.n_threads = 2;
    settings.n_threads_batch = 2;
    auto* context = llama_init_from_model(model, settings);
    if (!context) return 6;
    auto* sampler = llama_sampler_chain_init(llama_sampler_chain_default_params());
    // Code often must repeat an identifier exactly, even several lines in a row.
    llama_sampler_chain_add(sampler, llama_sampler_init_penalties(96, maxTokens > 512 ? 1.025f : 1.08f, 0.0f, 0.0f));
    llama_sampler_chain_add(sampler, llama_sampler_init_top_k(36));
    llama_sampler_chain_add(sampler, llama_sampler_init_top_p(0.91f, 1));
    llama_sampler_chain_add(sampler, llama_sampler_init_temp(temperature));
    llama_sampler_chain_add(sampler, llama_sampler_init_dist(LLAMA_DEFAULT_SEED));
    for (int pos = 0; pos < int(tokens.size()); pos += 256) {
        const int n = std::min(256, int(tokens.size()) - pos);
        if (llama_decode(context, llama_batch_get_one(tokens.data() + pos, n)) != 0) return 7;
    }
    for (int i = 0; i < maxTokens; i++) {
        llama_token id = llama_sampler_sample(sampler, context, -1);
        if (llama_vocab_is_eog(vocab, id)) break;
        char buf[1024];
        int len = llama_token_to_piece(vocab, id, buf, sizeof(buf), 0, false);
        if (len < 0) return 8;
        std::fwrite(buf, 1, len, stdout);
        std::fflush(stdout);
        if (llama_decode(context, llama_batch_get_one(&id, 1)) != 0) return 9;
    }
    llama_sampler_free(sampler);
    llama_free(context);
    llama_model_free(model);
    llama_backend_free();
    return 0;
}

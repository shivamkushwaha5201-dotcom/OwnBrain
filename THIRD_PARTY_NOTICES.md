# Third-party notices

OwnBrain is based on AnythingLLM at upstream commit `53ac2230e3c7d90cc66c7cb31a61bab70862bda9`, copyright Mintplex Labs Inc., under the [MIT license](LICENSE).

The source checkout contains dependency manifests and lockfiles. Node.js, npm packages, model weights, and llama.cpp binaries are installed separately. Their license terms and notices remain with those distributions.

| Component | License | Source |
| --- | --- | --- |
| llama.cpp | MIT | [License](https://github.com/ggml-org/llama.cpp/blob/master/LICENSE) |
| Qwen2.5 1.5B Instruct | Apache 2.0 | [Model card](https://huggingface.co/Qwen/Qwen2.5-1.5B-Instruct) |
| all-MiniLM-L6-v2 | Apache 2.0 | [Model card](https://huggingface.co/sentence-transformers/all-MiniLM-L6-v2) |
| Quantized model artifacts | Apache 2.0 | [Qwen2.5 on Ollama](https://ollama.com/library/qwen2.5), [all-minilm on Ollama](https://ollama.com/library/all-minilm) |
| React, Express, Prisma | MIT, MIT, Apache 2.0 | [React](https://github.com/facebook/react/blob/main/LICENSE), [Express](https://github.com/expressjs/express/blob/master/LICENSE), [Prisma](https://github.com/prisma/prisma/blob/main/LICENSE) |
| LanceDB, better-sqlite3 | Apache 2.0, MIT | [LanceDB](https://github.com/lancedb/lancedb/blob/main/LICENSE), [better-sqlite3](https://github.com/WiseLibs/better-sqlite3/blob/master/LICENSE) |

The npm packages are governed by their individual licenses. In particular, optional upstream integrations and their assets may carry different terms from OwnBrain’s MIT license.

Dependency metadata for 1,814 installed package versions was reviewed on Apple Silicon. Transitive packages include licenses such as LGPL-3.0-or-later (sharp’s libvips distribution) and dual MIT/GPL (JSZip). Several optional dependencies omit a package.json license field. Review their individual distributions before bundling or redistributing dependencies. The alpha release contains source only.

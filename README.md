# esptool-blood

Port experimental, público e independente do [esptool-js](https://github.com/espressif/esptool-js) para a linguagem Blood e WebAssembly. O objetivo é preservar o comportamento do original e deixar somente a integração com as APIs do navegador na camada host. **Não é um gravador de firmware utilizável ainda.**

## Estado observado mais recente

Consulte o [checkpoint datado de 02/01/2027](docs/current-progress.md) e seu [registro de evidências legível por agentes](docs/current-progress.json). Ele distingue integrações, runs observados, pendências, WIP e limitações; não é acompanhamento ao vivo, certificação de hardware ou release.

## Estado histórico da primeira fila integrada (snapshot de 01/01/2027)

A referência de código auditada é `ca1afe604b5210477d65f09e19bdd362df4b98cd`, não uma release. O projeto tem 34 símbolos FFI Blood distintos, 15 perfis de chips declarativos e oito famílias com observações de registradores estáveis (sete pendentes). A API pública integral do esptool-js — 22 exports de runtime, tipos e métodos — não está pronta. Nenhum hardware foi conectado aos testes; não use este código para gravar firmware real.

- Sessão ROM e conexão com consentimento explícito, simulada: SYNC, registradores, identificação e reconexão da mesma porta; mudança de baud/fluxo completo ainda pendentes.
- Web Serial e CH340/CH341 WebUSB experimentais em mocks. Recuperação de stream integrada ao host no #49 (`f18cf6e41e27308874c3c2da6c21774d24cd52d5`): invalidação de filas/epoch e comandos, testada somente em mocks; sem garantia de driver ou dispositivo real.
- Intel HEX, imagem binária, Base64, transformação de cabeçalho, planejamento, transferência e progresso comprimido limitados, verificação MD5 e guarda de stub em Blood; composição de loader, SPI, flash readback, erase, multiparquivo e stub RAM ainda pendentes.
- CI native/WASM, testes diferenciais do original fixado e artefatos experimentais; pacote ZIP testado por consumidor, sem lançamento desta fila. O PR #48 último da primeira fila integrada passou 15 workflows de push do candidato e 14 pós-merge aplicáveis; duplicatas e exceções por SHA/evento estão no relatório. Uma execução cancelada anterior não é aprovação.
- Consulte [estado verificável e próximas etapas](docs/PORT-STATUS.md), [grafo histórico de evidência](docs/port-work-graph.json), [inventário original gerado](docs/port-coverage.json), [mapeamento observado](docs/port-stage2-coverage.json), [Projeto 14](https://github.com/users/aloisiocosta-professor/projects/14/views/1). Sem porcentagem de paridade sem denominador completo.

## Baseline de referência 0.1.0-dev.1 (histórico)
- Upstream: esptool-js 0.8.3, commit `a7d2f6ff48eafa1a51b13986d9ea4a975e565912`; 42 testes originais aprovados (Node 24.24.0).
- [BloodPort](https://github.com/KnightShadows/BloodPort) 0.1.4, commit `b900a65033ab251343fac626aa549789e2c2e45f`; 43 testes nativos aprovados em Debian 13 x86-64. Ferramenta compilada e usada para análise, scaffold, record, build, diff, fuzz e gate.
- Blood 0.0.30; Clang/LLD 19.1.7. O módulo de protocolo compila como biblioteca nativa e WASM. WASM sem imports: 4.864 bytes, executado em Node/V8.
- Checksum XOR (estado i32) e codificação SLIP: 1.029 entradas (incluindo 65.535 bytes reservados), 6.174 comparações correspondentes com os métodos reais upstream. 7 replays e 50 fuzz cases do checksum via BloodPort. Nenhum chip conectado.
- TDD: 3 falhas esperadas e depois 3 testes aprovados no VM e no nativo. Lint 0; UBSan 3/3. ASan local recusado inicialmente por ausência de runtime, depois executado mas LeakSanitizer falhou no ambiente. A [primeira CI](https://github.com/aloisiocosta-professor/esptool-blood/actions/runs/53155552864) aprovou ASan e UBSan separadamente, mas falhou no gate estrito de BloodPort: a versão 0.1.4 chama ambos em uma única invocação, rejeitada pelo Blood 0.0.30. O patch de compatibilidade em patches/ preserva os dois testes separados e falha caso qualquer um falhe. A CI corrigida [passou inclusive o gate estrito](https://github.com/aloisiocosta-professor/esptool-blood/actions/runs/53155992640). A revisão seguinte encontrou perda de evidência em caso de falha; correção preserva os casos de cada execução, códigos de saída e logs de replay em diretórios únicos, com upload na CI mesmo quando falha.
- O gate simples do BloodPort verifica estrutura e compilação, não substitui `diff`, `fuzz` nem teste independente. Seu ranking também não é uma análise completa de segurança.

## Fatias históricas (não representam o estado atual)

### Candidato PORT-002
- Decodificação SLIP incremental em Blood com `fails { SlipError }`; 8 casos registrados do original e 1.024 comparações de frames fragmentados, sem divergências de payload/categoria de erro no teste local.
- Web Serial experimental em `web/serial.mjs`, com porta falsa em testes; 9 testes de integração Node. Não fornece API completa `Transport`, WebUSB, sessão ROM ou flashing. Teste de navegador/CI deve confirmar o SHA da proposta.
- [Especificação de paridade integral](docs/PARITY.md) e [inventário de cobertura](docs/port-coverage.json); nenhuma alegação de portagem completa, operação física ou paridade integral.

### Candidato PORT-004
- MD5 em Blood, com erro tipado e ponte WASM; [evidência e limitações](docs/MD5.md). Não implementa verificação de flash nem garante autenticidade.

### Candidato PORT-003
- Codec puro de pacotes e status em Blood, com erros tipados. [Baseline e limites](evidence/port-003-packets/README.md): duas divergências de segurança explícitas, sessão ROM ainda pendente.

### Sessão ROM nativa experimental
- Serviço Blood Transport explícito com needs/fails, sem provedor físico padrão. [Testes e limites](evidence/port-003-session/README.md); ponte assíncrona do navegador e identificação real do chip pendentes.

### Comandos ROM de leitura experimentais
- SYNC e leitura de registrador em Blood sobre o serviço nativo. [Casos originais](evidence/port-003-rom/README.md); nenhum hardware acessado.

### Dados de segurança e identificação
- GET_SECURITY_INFO e lookup ID/magic em Blood (15 famílias inventariadas); [evidência](evidence/port-003-security/README.md). Identificação física, cache, perfis completos e fluxo connect/detect ainda pendentes.

### Identificação ROM nativa
- Seleção por ID, fallback magic, inferência explícita S2 e cache linear por sessão. [Evidência e divergências](evidence/port-003-identity/README.md). Ainda sem reset/conexão assíncrona ou validação física.

### Sessão ROM assíncrona experimental
- Máquina de estados Blood comum ao driver nativo e ao WASM; host JS executa I/O e Web Serial experimental com flush/drain. [Escopo e evidências](evidence/port-003-async/README.md). Ainda sem conexão/reset/identificação completa no navegador ou teste físico.

## Arquitetura pretendida
```mermaid
flowchart LR
    Browser[Browser] --> Host[JS: consentimento Web Serial/WebUSB]
    Host --> Core[Blood/WASM: protocolo]
    Core --> Codec[Checksum e SLIP encode/decode: implementados]
    Core --> Session[Sessão ROM e comandos simulados: parcial]
    Core --> Image[Imagem e flash pure/simulado: parcial]
    Core --> Stub[Stub: guarda de intervalos; orquestração pendente]
    Host -. porta física não validada .-> Device[ESP32-S3]
    Oracle[esptool-js fixado] --> Tests[Teste diferencial]
    Core --> Tests
```

## Reproduzir
Requer Blood 0.0.30, Clang/LLD 19+ com compiler-rt, Node 24, Git. Veja [workflow](.github/workflows/ci.yml). No clone deste projeto, com upstream e BloodPort compilado conforme o workflow:

```sh
blood check
blood lint
blood test
blood build --target wasm32-unknown-unknown --emit cdylib -o protocol.wasm
node tools/differential.mjs ../upstream
node tools/decode-differential.mjs ../upstream
node --test tests/serial-host.test.mjs
bash tools/browser-test.sh
bash tests/replay_evidence.test.sh
bash tools/bloodport-replay.sh ../upstream ../bloodport-bin
```

A ponte experimental em `web/protocol.mjs` recebe `Uint8Array` (máx. 65.535 bytes, limitação explícita do protótipo), preserva o estado i32 e devolve bytes gerados por Blood. A API pública completa de esptool-js não está portada; o adaptador separado de porta serial é experimental e não implementa flash.

## Próximas etapas
[Plano verificável atualizado](docs/PORT-STATUS.md#próxima-fila-por-entregas). [#1](https://github.com/aloisiocosta-professor/esptool-blood/issues/1) núcleo com evidências; [#2](https://github.com/aloisiocosta-professor/esptool-blood/issues/2) transporte, chunking e erros; [#3](https://github.com/aloisiocosta-professor/esptool-blood/issues/3) sessão ROM e identificação ESP32-S3; [#4](https://github.com/aloisiocosta-professor/esptool-blood/issues/4) paridade posterior; [#5](https://github.com/aloisiocosta-professor/esptool-blood/issues/5) governança e CI/CD. Sem operações físicas destrutivas por padrão.
Licença Apache-2.0, créditos em NOTICE. Evidência local em `evidence/`; logs isolados, sem dados de hardware ou credenciais.

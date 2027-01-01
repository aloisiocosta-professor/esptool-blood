# Estado verificável da portagem — primeira fila integrada

Snapshot histórico do código em develop **ca1afe604b5210477d65f09e19bdd362df4b98cd**, árvore 02044ac6bcec0b4f0c74158b4aa7ed39dc29fba0. Upstream fixo esptool-js 0.8.3 (a7d2f6ff48eafa1a51b13986d9ea4a975e565912). [Projeto 14](https://github.com/users/aloisiocosta-professor/projects/14/views/1) e issues são as fontes de estado operacional; este arquivo é um registro datado, não consulta ao vivo.

## O que foi comprovado
- 34 símbolos FFI Blood presentes, compilados em native/WASM em candidatos da fila; não são os 22 exports públicos do JavaScript original. Até aqui 15 perfis declarativos e oito famílias com observação de registradores estáveis: ESP32, ESP32-S3, ESP32-C3, ESP32-C2, ESP32-C6, ESP32-H2, ESP32-H21, ESP32-H4. Faltam sete: ESP8266, ESP32-S2, ESP32-S31, ESP32-C61, ESP32-C5, ESP32-E22, ESP32-P4. Nenhuma família tem interoperabilidade física comprovada.
- Último PR #48: 3.996 comparações por runtime (native e WASM), 618 divergências deliberadas (606 overflow / 12 E22 sem metadata residente); 71.082 casos adicionais do revisor (35.472 native e 35.610 WASM), sem resultado inesperado. Não autentica stub, executa RAM ou publica APK/executável. Ver [#48](https://github.com/aloisiocosta-professor/esptool-blood/pull/48#issuecomment-8289756600).
- #47: 9 MD5 e 15 read traces projetados; 1.024 casos de progresso, digest sintético 16 MiB, 6.158 casos adicionais do revisor. Seis status + dois casos do host e 25 SPI ainda não integrados. #43: caso 1 MiB compilado passou; VM interpretada 1 MiB permanece bloqueada nos tempos registrados; não é inflater incremental.
- #44 corrigiu uma falha de epoch observada em revisão; 53 casos de conexão e 140 janelas adicionais verificadas. #45 é apenas helper isolado de recuperação de stream, sem conexão a web/serial.mjs.
- Nenhuma gravação, leitura, reset ou erase real. Main observada no commit inicial cecf213aa8223a2788ce4aef642cd0a35740494a; nenhum release/tag publicado nesta fila. Pacote de desenvolvimento ZIP foi testado por consumidor independente, não lançamento de versão.
- Não há denominador completo de métodos/API/contratos de plataforma; **não há porcentagem de conclusão**. Números de testes são contagens distintas e não devem ser somados como cobertura. O [inventário original gerado](port-coverage.json) continua idêntico ao gerador; o [mapa observado deste SHA](port-stage2-coverage.json) é separado e não substitui a prova de reprodutibilidade.

## Integrações rastreáveis
Contagens observadas de workflows: P=push candidato, R=pull_request candidato, D=push pós-merge. Sucesso sobre total retornado para SHA/evento exactos; path filters podem omitir; nenhuma ausência é sucesso. O [grafo JSON](port-work-graph.json) contém IDs individuais, status e conclusões. Estado verificado em janela aproximada 2027-01-01T20:13Z approximate observation window; novas execuções devem ser conferidas diretamente no GitHub.

|PR|SHA integrado|P|R|D|
|---|---|---:|---:|---:|
|[#15](https://github.com/aloisiocosta-professor/esptool-blood/pull/15)|`c7b4dcda1129aed2ab17e4eed09093d7d548665d`|1/1|1/1|1/1|
|[#31](https://github.com/aloisiocosta-professor/esptool-blood/pull/31)|`8b59fb8438d5b6ba9ceb1294210d4db080e4dd60`|2/2|2/2|2/2|
|[#30](https://github.com/aloisiocosta-professor/esptool-blood/pull/30)|`21fb53f6f713853d0f23bbeb4fd276a8832e8736`|2/2|3/3|5/5|
|[#33](https://github.com/aloisiocosta-professor/esptool-blood/pull/33)|`d04325e6e02794ec3bafce5451ce79973c8a106e`|3/3|3/3|3/3|
|[#32](https://github.com/aloisiocosta-professor/esptool-blood/pull/32)|`28d5c51324ef2871aa3078d579e8a1f02a29fb26`|4/4|4/4|4/4|
|[#34](https://github.com/aloisiocosta-professor/esptool-blood/pull/34)|`f82bfa362b5d2dc1059c3e8c4f44917dcf0c85ff`|5/5|5/5|5/5|
|[#35](https://github.com/aloisiocosta-professor/esptool-blood/pull/35)|`ee552253a060c49bdfdd33000c36135f5865c669`|5/5|4/4|4/4|
|[#36](https://github.com/aloisiocosta-professor/esptool-blood/pull/36)|`61aa988ad19687b9a8bc1d1bd1d180278269949c`|6/6|5/5|5/5|
|[#37](https://github.com/aloisiocosta-professor/esptool-blood/pull/37)|`3c12bde4d4f859c70d9d2f115909634ad980e8fb`|7/7|7/7|7/7|
|[#38](https://github.com/aloisiocosta-professor/esptool-blood/pull/38)|`07b50d2ef5fa8606bd6bcfbb0da4c07d405938c3`|8/8|8/8|8/8|
|[#39](https://github.com/aloisiocosta-professor/esptool-blood/pull/39)|`cb03ee3015d833af0248ab0e3854c015a1b1f0fa`|9/9|7/7|7/7|
|[#40](https://github.com/aloisiocosta-professor/esptool-blood/pull/40)|`223b9d33ccd003f79a15e3dae2f806ca9109c1da`|10/10|10/10|10/10|
|[#41](https://github.com/aloisiocosta-professor/esptool-blood/pull/41)|`01bf40b6fe4985b52332db5bd3a7bf59de26ddb9`|10/10|8/8|8/8|
|[#42](https://github.com/aloisiocosta-professor/esptool-blood/pull/42)|`7c41ef99802505f6ad3e3f10f44ca2cf183144bb`|11/11|11/11|11/11|
|[#43](https://github.com/aloisiocosta-professor/esptool-blood/pull/43)|`39e2d55e13a2705850d78742a125125066ff89ef`|12/12|1/1|12/12|
|[#44](https://github.com/aloisiocosta-professor/esptool-blood/pull/44)|`9d8d04453ef40a4b2465785e239f5048d608950d`|9/9|12/12|11/12|
|[#45](https://github.com/aloisiocosta-professor/esptool-blood/pull/45)|`984e357307fa42dad744e74fe3958949fac30955`|13/13|10/10|10/10|
|[#47](https://github.com/aloisiocosta-professor/esptool-blood/pull/47)|`843b3c4039843877fde22986dd7982102f41165a`|14/14|13/13|13/13|
|[#48](https://github.com/aloisiocosta-professor/esptool-blood/pull/48)|`ca1afe604b5210477d65f09e19bdd362df4b98cd`|15/15|12/14|14/14|

Exceções: #33 primeiro protocolo pós-merge falhou na espera do navegador; artefato 18417754566 preservado, rerun 53182240230 aprovado. #44 pós-merge conta 11/12, [53190866826](https://github.com/aloisiocosta-professor/esptool-blood/actions/runs/53190866826) cancelado; rerun solicitado, não aprovado neste snapshot. #48 dois jobs duplicados de PR ainda instalando; todos os 15 push do candidato e 14 pós-merge aplicáveis passaram. Não confundir candidato com merge.

**Verificação posterior:** a reexecução do mesmo run #44 53190866826 passou; todos os 12 pós-merge exatos agora aprovados, mantendo o cancelamento anterior no grafo. #48 duplicata 53191995537 passou e 53191995671 ainda em progresso; 13/14 nesta segunda observação (todos os 15 push exatos já aprovados).

## Próxima fila por entregas
|Issue|Estado de evidência|Implementação observada|Obrigação restante|
|---|---|---|---|
|[#16](https://github.com/aloisiocosta-professor/esptool-blood/issues/16)|partial|Merged #30 / reset/lifecycle; selected-port open, typed timeout/peek #44|Complete reset class/API matrix, physical separately|
|[#17](https://github.com/aloisiocosta-professor/esptool-blood/issues/17)|partial|Merged #15/#33 and guard #44; ROM sync/readReg/security/identity async replay|Remaining register write/status/operation composition and public facade|
|[#18](https://github.com/aloisiocosta-professor/esptool-blood/issues/18)|partial|Merged #34/#38/#41: 15 declarative and 8 observation families|Reconstruct seven remaining snapshot family methods; USB eligibility/postConnect; no hardware|
|[#19](https://github.com/aloisiocosta-professor/esptool-blood/issues/19)|partial|Merged #32/#37/#40 pure Intel HEX/binary/Base64/header rewrite|Web adapter to compiled exports; API normalization; flash composition|
|[#20](https://github.com/aloisiocosta-professor/esptool-blood/issues/20)|partial|Merged #31 and bounded zlib plan|Exact planning integration and limits; streaming separate #46|
|[#21](https://github.com/aloisiocosta-professor/esptool-blood/issues/21)|partial|Merged #42 CH340/CH341 fake WebUSB only|CH343 unsupported and explicit no generic USB-JTAG claim; integrate loader and physical separately|
|[#22](https://github.com/aloisiocosta-professor/esptool-blood/issues/22)|partial|Merged #45 isolated helper; web/serial unchanged|Wire discontinuity into queue/SLIP/active operations/generation, errors/logs, trace scopes|
|[#23](https://github.com/aloisiocosta-professor/esptool-blood/issues/23)|partial|Merged #44 corrected cross-epoch connect/sync/identify/recovery|ChangeBaud command and probe, main/after composition, USB eligibility and stub restore|
|[#24](https://github.com/aloisiocosta-professor/esptool-blood/issues/24)|partial|Merged #47 pure read request, ACK progression, MD5 normalization|6 status+2 host paths, 25 SPI cases, actual fake transport/readback/MD5 and restore|
|[#25](https://github.com/aloisiocosta-professor/esptool-blood/issues/25)|partial|Merged #48 pure resident guard, 21 metadata profiles, no payload|Actual stub validation/authentication, RAM begin/data/finish/OHAI on mocks; USB policy; no hardware|
|[#26](https://github.com/aloisiocosta-professor/esptool-blood/issues/26)|partial|Merged #36/#43 simulated transfer and bounded compressed progress|Multi-file flash, full status/ACK, readback verification, erase and end/reset; not streaming|
|[#27](https://github.com/aloisiocosta-professor/esptool-blood/issues/27)|pending|22 original runtime exports mapped; 34 compiled FFI exports different denominator|TypeScript public classes/types/defaults/errors and every original test equivalent|
|[#28](https://github.com/aloisiocosta-professor/esptool-blood/issues/28)|partial|Merged #39 experimental manifest/ZIP/download consumer|Fresh SHA artifact consumer, review scope, license/signing and explicit release gates; no main publication|
|[#29](https://github.com/aloisiocosta-professor/esptool-blood/issues/29)|blocked|No physical tests or permissions exercised|Specific read-only first physical authorization and target/test plan; no automatic physical operations|
|[#46](https://github.com/aloisiocosta-professor/esptool-blood/issues/46)|pending|Bounded repeated-prefix approach #43 NOT streaming|Audit one-pass/resumable inflater with bounds/oracles and compiled/VM performance; 1 MiB interpreted blocked|

As issues abertas verificadas são #2–#5, #16–#29 e #46 (19). Nenhuma issue ampla deve fechar somente por uma fatia. O #1 é histórico; status do quadro de Projeto em checkpoints anteriores não é estado atual confirmado. Dependências amplas são refinadas em estágios: #22 invalidar geração/filas, #23.2a baud+probe, #25 admissão validação e stub mock, #23.2b restauração; #19 adaptador web e #18 sete perfis restantes podem avançar em paralelo; #24 SPI e leitura efetiva, #26 composição de flash/erase, #46 inflater auditado, #27 API completa, #28 distribuição; #29 somente autorização específica.

## Especificação próxima de stub
[Oracle reconstruído](../evidence/port-004-stub-orchestration/README.md) e [contrato de implementação](../evidence/port-004-stub-orchestration/SPEC.md). Nada neste documento autoriza uma operação física.

## Atualização posterior — PR #49 integrado

Develop `f18cf6e41e27308874c3c2da6c21774d24cd52d5`, árvore `8ccbe6065d1beb55ce4ce41e65f8a1956b603772`. Candidato `6f9f263a7046bb69fc440084f144cc5d32f2a082`: 11/11 push e 11/11 PR verdes; 11 pós-merge ainda em andamento na consulta inicial. [Revisão independente](https://github.com/aloisiocosta-professor/esptool-blood/pull/49#issuecomment-8290117918) e achados históricos preservados. #22 passou de helper isolado para integração simulada: descarte de filas/frames parciais, invalidação de epoch, comandos/reset/baud direto, sem retry automático. 18 host, 4 WASM e Chromium, 53 connect, 44 ROM, 26 lifecycle e 18 casos independentes. A API completa, baud de alto nível, drivers/hardware não comprovados. #22 permanece parcial. [#55](https://github.com/aloisiocosta-professor/esptool-blood/issues/55) é nova proposta Backlog para eficiência CI sem perder gates, não implementação.

A falha de reprodutibilidade do inventário gerado no candidato inicial de #50 (run 53193574276) foi preservada. O arquivo `docs/port-coverage.json` permanece idêntico à base e ao gerador; mapeamento observado em arquivo separado.

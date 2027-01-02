# Estado verificável — checkpoint de 02/01/2027

**Develop observado:** `4916bdad2f8fac75dca7497db00ed1e074eaf7d7` (árvore `06ee8cfdc8ed6cf4f748c29d6fe58d95de96d145`). Janela aproximada 2027-01-02T01:28Z–01:29Z (aproximada; consultas sequenciais, não atômicas; integrações anteriores mantêm a consulta original). Esta é uma fotografia histórica, não consulta ao vivo. O [JSON correspondente](current-progress.json) registra IDs de runs, conclusões, receipts, dependências propostas e limites. O [Projeto 14](https://github.com/users/aloisiocosta-professor/projects/14/views/1) continua fonte de acompanhamento, não consultada neste checkpoint. Veja também o [snapshot anterior](PORT-STATUS.md) e o [mapa histórico original](port-stage2-coverage.json), preservados.

## Integrações observadas

| PR | SHA integrado | Escopo estritamente observado | Push candidato | PR candidato | Push develop |
|---|---|---|---:|---:|---:|
| [#49](https://github.com/aloisiocosta-professor/esptool-blood/pull/49) | `f18cf6e` | #22: recuperação experimental integrada em mocks; não equivale a transporte completo | 11/11 | 11/11 | 11/11 |
| [#50](https://github.com/aloisiocosta-professor/esptool-blood/pull/50) | `4a5b6ec` | Mapa de evidências e contrato documental; não é implementação | 11/11 | 10/10 | 10/10 |
| [#51](https://github.com/aloisiocosta-professor/esptool-blood/pull/51) | `7a80e21` | #19: adaptador de imagem Blood/WASM limitado | 12/12 | 11/11 | 11/11 |
| [#52](https://github.com/aloisiocosta-professor/esptool-blood/pull/52) | `c244687` | #18: 15 perfis declarados com métodos de observação estável reproduzidos em snapshots; não cobertura integral de cada família | 12/12 | 11/11 | 11/11 |
| [#53](https://github.com/aloisiocosta-professor/esptool-blood/pull/53) | `1f5fc71` | #26: composição de múltiplos arquivos e efeitos simulados; não validação física | 12/12 | 12/12 | 12/12 |
| [#54](https://github.com/aloisiocosta-professor/esptool-blood/pull/54) | `0f5276c` | #23: transição de baud protegida em mock; não interoperabilidade física | 14/14 | 17/17 | 17/17 |
| [#56](https://github.com/aloisiocosta-professor/esptool-blood/pull/56) | `e717085` | #55: Stage A, inventário e identidade de candidato; testes não são promoção de gate | 18/18 | 12/12 | 12/12 |
| [#58](https://github.com/aloisiocosta-professor/esptool-blood/pull/58) | `c3926bb` | #55: Stage B, reconciliação de observações históricas; ausência não é sucesso | 12/12 | 12/12 | 12/12 |
| [#59](https://github.com/aloisiocosta-professor/esptool-blood/pull/59) | `03f659c` | #28: consumidor de pacote sintético com adaptador de imagem (Linux/WASM); não release | 12/12 | 12/12 | 12/12 |
| [#60](https://github.com/aloisiocosta-professor/esptool-blood/pull/60) | `d4cd43b` | #27: inventário histórico de contratos e casos do original, não implementação ou paridade | 11/12 | 12/12 | 24/24 |
| [#61](https://github.com/aloisiocosta-professor/esptool-blood/pull/61) | `4916bda` | #55: Stage C, proveniência histórica de artefato vinculada ao SHA exato; não certificação integral nem promoção de gate | 12/12 | 12/12 | 0/12 |

Cada célula conta somente conclusões success entre runs retornados para o SHA/evento exato em consulta sequencial. Não significa que todos os gates possíveis foram executados; não se conta ausência como sucesso. No #60 a consulta pós-merge posterior retornou 24/24 sucessos (incluindo duplicatas; não 24 gates distintos); na consulta inicial pós-merge havia 1/12 sucesso, 11 em andamento, preservados em `previousObservation` no JSON. Push candidato #60 continua 11/12 no recorte consultado. O #61 tem 12/12 push e 12/12 PR candidato, porém 0/12 pós-merge concluídos com sucesso no instante da consulta: os 12 permaneciam em andamento, não falhas nem aprovações. Veja os IDs e estados individuais no JSON.

## Denominadores e evidência

- 15 perfis de chip declarados, com observação estável em snapshots ([PR #52](https://github.com/aloisiocosta-professor/esptool-blood/pull/52)), **não 15 chips fisicamente validados** nem paridade de todos os métodos.
- [Catálogo original](public-api-inventory.json) registra 22 símbolos runtime, 19 exports somente de tipo, 9 arquivos de teste e 42 casos, no SHA histórico `c3926bb08ce32783a4bd297c31a239fa7f9523b5`. Desses, 21 contratos runtime parciais/1 pendente; 37 casos com evidências parciais relacionadas/5 pendentes. Zero equivalências completas certificadas; 42 testes originais aprovados no log histórico são apenas a baseline do original. O catálogo integrado pelo #60 não modifica esse checkpoint.
- [Pacote de desenvolvimento](https://github.com/aloisiocosta-professor/esptool-blood/actions/runs/53228193572): produtor e consumidor em runner separado declarados success no SHA `03f659cab22b63c69cc955843b173df6c4459cbb`. Artefato [18436273205](https://github.com/aloisiocosta-professor/esptool-blood/actions/runs/53228193572/artifacts/18436273205), 1307262 bytes; digest do ZIP externo Actions `sha256:2a082f04ce74945b09c9f97412e6c1340d77f9f14242e2b7a4f36d98c7539502`. Metadados consultados, não bytes baixados neste checkpoint. Não é release nem prova de compilação reproduzível em qualquer plataforma.
- Main observado em `cecf213aa8223a2788ce4aef642cd0a35740494a`; nenhum ref tag retornado. Não há lançamento certificado neste checkpoint.
- Não há evidência de operação física; não usar o protótipo para gravar firmware real. Não há porcentagem de paridade demonstrada.

## Retenções e governança

- [PR #57](https://github.com/aloisiocosta-professor/esptool-blood/pull/57), vinculado à [Issue #21](https://github.com/aloisiocosta-professor/esptool-blood/issues/21): aberto, não integrado; revisão interrompida preservada, sem nova tentativa.
- [Issue #24](https://github.com/aloisiocosta-professor/esptool-blood/issues/24): retenção separada; revisão interrompida preservada, sem nova tentativa.
- [Issue #25](https://github.com/aloisiocosta-professor/esptool-blood/issues/25#issuecomment-8293267284): WIP native mock + continuation separately reviewed; not integrated, production async ABI and hosted CI not certified. SHA `c6e3a77b7033d3990893e4507d6efe95f9a878c8`.
- [Issue #55 / PR #61](https://github.com/aloisiocosta-professor/esptool-blood/pull/61): Stage C integrado; CI pós-merge ainda em andamento. WIP histórico `55e0ed99c7efb61b682e2ffc306a2c4ef21df329`, [revisão independente do WIP](https://github.com/aloisiocosta-professor/esptool-blood/issues/55#issuecomment-8295404062) e [revisão do candidato](https://github.com/aloisiocosta-professor/esptool-blood/pull/61#issuecomment-8295701436).

Stage A/B integrados (#56/#58), observacionais; Stage C integrado (#61) vincula provenance histórica, não representa promoção automática de gates. Nenhuma alteração de política de proteção, workflow ou produção neste checkpoint. Não repetir revisão interrompida nem encaminhar tal revisão para contornar retenção.

## Fila de atividades seguras e rastreáveis

20 issues abertas retornadas pela busca GitHub no recorte. Dependências são plano adaptado do grafo histórico, não vínculos parent/sub-issue confirmados ao vivo. Não fechamos issues pela simples integração de fatias.

| Issue | Dependências propostas | Próximo passo seguro/documental |
|---|---|---|
| [#2](https://github.com/aloisiocosta-professor/esptool-blood/issues/2) [PORT-002] Transporte Web Serial e WebUSB | — | Acompanhar critérios abertos das subissues #16/#21/#22. |
| [#3](https://github.com/aloisiocosta-professor/esptool-blood/issues/3) [PORT-003] ESP32-S3: sessão ROM e operações não destrutivas | — | Acompanhar critérios abertos das subissues #17/#23/#24, respeitando retenção de revisão. |
| [#4](https://github.com/aloisiocosta-professor/esptool-blood/issues/4) [PORT-004] Paridade de gravação, imagens e demais chips | — | Acompanhar critérios das subissues #18/#19/#20/#25/#26/#46. |
| [#5](https://github.com/aloisiocosta-professor/esptool-blood/issues/5) [PORT-005] Governança, CI/CD e distribuição | — | Acompanhar #27/#28/#29/#55 sem confundir artefato com lançamento. |
| [#16](https://github.com/aloisiocosta-professor/esptool-blood/issues/16) [PORT-002.1] Ciclo de vida Web Serial e reset | #15 | Matriz documentada de contratos e evidências. |
| [#17](https://github.com/aloisiocosta-professor/esptool-blood/issues/17) [PORT-003.1] Orquestrar SYNC, registradores, segurança e identidade no WASM | #15 | Auditoria documental de contratos públicos e vínculo de casos. |
| [#18](https://github.com/aloisiocosta-professor/esptool-blood/issues/18) [PORT-004.1] Perfis e métodos dos 15 chips | — | Inventariar métodos não comprovados e limitações, preservando os snapshots. |
| [#19](https://github.com/aloisiocosta-professor/esptool-blood/issues/19) [PORT-004.2] Formatos de imagem e Intel HEX | #18 | Rastrear casos faltantes de conformidade pública, sem novo código. |
| [#20](https://github.com/aloisiocosta-professor/esptool-blood/issues/20) [PORT-004.3] Planejamento puro de flash e compressão | #18 | Inventário de lacunas já registradas; sem afirmar cobertura de streaming. |
| [#21](https://github.com/aloisiocosta-professor/esptool-blood/issues/21) [PORT-002.2] Adaptador WebUSB WCH CH340/CH341 | #16 | PR #57 retido: não repetir revisão interrompida nem contornar limite; preservar evidências anteriores. |
| [#22](https://github.com/aloisiocosta-professor/esptool-blood/issues/22) [PORT-002.3] Observabilidade e API de transporte | #16 | Relacionar observabilidade e contratos públicos aos receipts. |
| [#23](https://github.com/aloisiocosta-professor/esptool-blood/issues/23) [PORT-003.2] Conexão completa e ciclo de sessão | #16, #17, #18 | Rastrear limites e lacunas de conformidade, sem operação física. |
| [#24](https://github.com/aloisiocosta-professor/esptool-blood/issues/24) [PORT-003.3] Leitura flash, ID SPI e verificação MD5 | #17, #18, #23, #25 | Retido: não repetir revisão interrompida nem contornar limite. |
| [#25](https://github.com/aloisiocosta-professor/esptool-blood/issues/25) [PORT-004.4] Seleção de stub e transferência RAM simulada | #17, #18, #20 | WIP experimental nativo/continuação não integrado; registrar recibos sem avançar escopo retido. |
| [#26](https://github.com/aloisiocosta-professor/esptool-blood/issues/26) [PORT-004.5] Fluxo integral de flash em dispositivo simulado | #17, #18, #19, #20, #23, #24, #25, #46 | Manter links aos resultados simulados, sem equiparar a fluxo real. |
| [#27](https://github.com/aloisiocosta-professor/esptool-blood/issues/27) [PORT-005.1] Contratos da API pública e corpus de conformidade | #16, #17, #18, #19, #20, #21, #22, #23, #24, #25, #26 | Reconciliar inventário histórico com novas evidências e evitar certificação sem provas completas. |
| [#28](https://github.com/aloisiocosta-professor/esptool-blood/issues/28) [PORT-005.2] Empacotamento, distribuição e release verificável | #27 | Verificar metadados e provenance dos artefatos de teste; release continua aberta. |
| [#29](https://github.com/aloisiocosta-professor/esptool-blood/issues/29) [PORT-005.3] Evidência de interoperabilidade física, separada de CI | #23, #24 | Nenhuma operação física neste checkpoint; requer plano e autorização específica. |
| [#46](https://github.com/aloisiocosta-professor/esptool-blood/issues/46) [PORT-004.5a] Inflater zlib incremental auditado e progresso de flash em uma passagem | #20 | Documentar limitação de streaming existente; nenhuma implementação neste checkpoint. |
| [#55](https://github.com/aloisiocosta-professor/esptool-blood/issues/55) [PORT-005.4] Medir e reduzir duplicação de CI sem perder gates de evidência | — | Stage C integrado no #61; observar CI pós-merge; separar metadados, artefato e gate. Vinculação autenticada integral continua não comprovada. |

Preservar evidências antigas; após novas integrações publicar um novo checkpoint datado, sem alterar retrospectivamente os resultados anteriores.

# Inventário de contratos públicos (issue #27)

**Snapshot documental, não um resultado de paridade.** Referência: esptool-js 0.8.3, commit `a7d2f6ff48eafa1a51b13986d9ea4a975e565912`. Base integrada observada: `c3926bb08ce32783a4bd297c31a239fa7f9523b5`, árvore `536e80b881da76b0d24ab4c97bd5fdb5cb77a659`. Nenhum candidato aberto ou WIP foi incorporado. Nenhum dispositivo foi utilizado.

## Denominadores distintos

| Unidade | Inventariada | Evidência histórica relacionada | Pendente | Equivalência completa certificada |
|---|---:|---:|---:|---:|
| Exports runtime originais | 22 | 21 parciais | 1 | 0 |
| Exports somente TypeScript | 19 | 0 certificadas | 19 | 0 |
| Casos de teste originais (9 arquivos) | 42 | 37 parciais | 5 | 0 |

Também foram catalogadas 235 ocorrências de membros declarados, públicos ou protegidos, das classes e interfaces exportadas. São nomes e formas declarativas, não contratos integralmente verificados (membros herdados, tipos completos, overloads, valores padrão e erros ainda exigem análise). Os exports WASM/FFI internos têm outro denominador. Não somar esses números, nem usar os testes relacionados como percentual de portagem.

### Mapeamento dos testes

| Arquivo original | Casos | Parcial | Pendente | Limite principal |
|---|---:|---:|---:|---|
| change-baud.test.js | 6 | 4 | 2 | Subset simulado, sem facade ESPLoader completa |
| esm-load.test.js | 4 | 1 | 3 | Consumidor experimental, não pacote público equivalente |
| hard-reset.test.js | 4 | 4 | 0 | Classes públicas e contratos exatos ainda pendentes |
| intel-hex.test.js | 6 | 6 | 0 | Forma e erros da API pública ainda não certificados |
| md5.test.js | 2 | 2 | 0 | Vectors e slices de digest são provas relacionadas |
| reopen-baud.test.js | 4 | 4 | 0 | Contrato do Transport público ainda pendente |
| update-image-flash-params.test.js | 7 | 7 | 0 | Diferenças intencionais e composição pública pendentes |
| webserial-read.test.js | 6 | 6 | 0 | Testes host relacionados com streams sintéticos |
| write-flash-progress.test.js | 3 | 3 | 0 | Progresso simulado não é prova da API completa |

[Inventário gerado](public-api-inventory.json) contém cada título literal e localização no original, hash do arquivo, status e o escopo da evidência. [Mapa curado](public-api-evidence-map.json) vincula cada export e cada família de teste aos arquivos históricos na base integrada. `partial` significa que existe evidência relacionada à família ou ao símbolo, **não** que o caso específico original já passou no candidato; `pending` significa ausência de evidência individual mapeada. Para cada referência preservamos SHA-256 dos bytes no commit de base.

Os 42 títulos correspondem ao arquivo histórico `evidence/upstream-tests.log` (42 aprovados no **original**, não no candidato). Este trabalho não executou novamente o suite original nem código de dispositivo. Os gates de paridade em `PARITY.md` permanecem. O gerador recusa `complete` neste snapshot: uma futura promoção de status precisa de um novo esquema/registro com o contrato individual, replay equivalente, divergências explícitas e evidência no SHA atual. A issue #27 permanece aberta.

## Reprodução

Use o clone local do upstream fixado e seu TypeScript 5.3.3, conforme lock original. A compilação do original não é necessária ao inventário de metadados. O gerador usa `git show` dos objetos fixados, não arquivos alterados da árvore de trabalho; não importa o código de aplicação. Node v24.24.0 foi usado nesta execução. Comandos (um por linha):

```bash
node tools/public-api-inventory.mjs ../upstream > /tmp/public-api-inventory.json
cmp docs/public-api-inventory.json /tmp/public-api-inventory.json
API_UPSTREAM=../upstream node --test tests/api_inventory/inventory.test.mjs
```

A implementação lê somente declarações diretas e registros de testes do original, além de referências de evidência do candidato integrado. Os seis testes verificam denominadores, reprodução exata, chaves e casos faltantes, status de conclusão indevido, referências inválidas e ausência de alegações de release ou hardware. [Evidência deste trabalho](../evidence/port-005-api-inventory/README.md).

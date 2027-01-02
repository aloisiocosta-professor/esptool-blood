# #27 — evidência de inventário documental

- Referência original do contrato: `a7d2f6ff48eafa1a51b13986d9ea4a975e565912`, árvore original obtida por Git. Candidato histórico integrado: `c3926bb08ce32783a4bd297c31a239fa7f9523b5`/`536e80b881da76b0d24ab4c97bd5fdb5cb77a659`.
- Ambiente: Linux x86-64, Node 24.24.0, TypeScript 5.3.3 fixado pelo lock original. Nenhuma operação física ou execução nova do esptool-js foi realizada.
- RED: `node --test tests/api_inventory/inventory.test.mjs`, exit 1 por módulo de inventário ausente. Retido `red.log` com somente caminhos absolutos privados substituídos pelo marcador `[candidate-checkout]`.
- GREEN: `node tools/public-api-inventory.mjs ../upstream` seguido por `node --test tests/api_inventory/inventory.test.mjs`, exit 0; 6/6. O snapshot é derivado de blobs Git fixados, reproduzido duas vezes no teste. Metadados das 42 linhas de teste confrontados com log histórico do original.
- `manifest.sha256` cobre os arquivos de documentação, fonte do gerador, testes e logs deste candidato. Não é assinatura nem prova de compatibilidade externa. Não publicar release com base neste resultado.
- Limitações: 22 exports runtime (21 parciais, 1 pendente), 19 types somente inventariados, 42 casos (37 parciais por família, 5 pendentes), 0 equivalentes completos certificados. Sem implementação de API pública, sem ambiente de hardware, sem mudança de workflow ou gate. Não se trata de revisão de nenhum candidato não integrado. Issue #27 permanece aberta.

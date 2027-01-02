# PORT-005.4 — Stage B: observação e reconciliação de metadados

WIP de #55, baseado em develop e7170858da951307c2562dfbb22139ba87cc246d (Stage A já integrada). Não modifica nenhum workflow, proteção, código Blood, critério de merge ou trigger. Não executa cancelamentos. Não interpreta filtros de paths; uma ausência permanece ausência.

## Contrato

- A projeção sanitizada `pr56-connector-observation.json` veio de consultas reais, somente leitura, pelo conector GitHub autorizado, em 2027-01-02 aproximadamente 00:34 UTC. Repositório público `aloisiocosta-professor/esptool-blood`, ID 1520647529. O PR #56 e os runs foram consultados pelo SHA candidato exato, separadamente por `push` e `pull_request`; os jobs/steps e artefatos vieram dos endpoints por run; os marcadores SHA de checkout vieram dos logs de cada job. Não armazenamos o conteúdo bruto dos logs, headers, URLs assinadas, credenciais ou dados da máquina.
- Os 30 runs (18 push, 12 PR) têm 32 jobs observados (19 push, 13 PR). A identidade do commit sintético de merge PR ea2ad84ed72279064648cfbe26a402c2e9f78c14 foi confirmada por fetch Git **exato** a partir do repositório e verificação de árvore e pais, e a árvore é igual à do candidato 3565e4b756445c684484b6de6f7f55ec3284f599. Todos os marcadores individuais de checkout capturados foram head ou merge com a mesma árvore. A ordem dos pais é base 0f5276cd13601edc40cf15514ce220922ce21388 e head. A igualdade não decorre do nome do workflow.
- O resultado do replay é **18/19 workflows e 19/20 jobs com metadados de sucesso observados**; falta `.github/workflows/serial-recovery.yml` nos dois eventos para esse candidato. A ausência não foi classificada como sucesso, nem investigada como falha de código (paths podem excluir). A cobertura normalizada de Stage B não é idêntica ao julgamento histórico de integração de gates aplicáveis do PR.
- Artefatos: IDs, tamanho, data de expiração e digest vieram dos metadados do GitHub, vinculados ao run e head exato. O download via conector do artefato Stage A 18430083466 retornou uma referência de arquivo ZIP reutilizável; não houve acesso permitido aos bytes locais desse arquivo. Não se verificou o conteúdo do ZIP contra o SHA, e não se declara validação dos bytes. Não há prova criptográfica assinada da execução.
- A API do conector normaliza os campos de run e não expõe caminho/attempt bruto nem identidade completa em cada objeto. No replay, a associação de workflow é por nome exclusivo no inventário, ID consistente entre eventos, e metadata do artefato; o cliente REST implementado para uso autorizado via gh verifica caminho, repo, SHA, evento, workflow ID e tentativa dos jobs diretamente da API bruta. A tentativa via gh neste ambiente saiu bloqueada (cliente sem autenticação, exit 4 na consulta GET inicial); não se copiou ou solicitou token. Assim a execução local do coletor REST por gh permanece não validada com credencial real, embora o conector tenha observado dados reais e os testes exercitem o contrato do coletor.
- O JSON publicado é **replay offline**, não recibo autenticado reutilizável; modificar seu campo source não cria confiança. Mesmo uma adulteração coordenada e estruturalmente válida pode passar pelo replay. A CLI em modo observe usa apenas GET no repo fixado e sinaliza observação live em tempo de execução, não uma aprovação, uma assinatura nem attestation do runner. Os testes simulados da API não contam como consulta real ao GitHub. Não há autorização automática de merge em nenhum modo.

## Reproduzir (em clone do repo)

`git fetch origin ea2ad84ed72279064648cfbe26a402c2e9f78c14`

`PYTHONDONTWRITEBYTECODE=1 python3 -m unittest discover -s tests/ci_reconcile -v`

`PYTHONDONTWRITEBYTECODE=1 python3 tools/ci-reconcile.py replay --observation evidence/ci-reconcile/pr56-connector-observation.json`

`PYTHONDONTWRITEBYTECODE=1 python3 -m unittest discover -s tests/ci_efficiency -v`

Somente em ambiente com acesso gh já autorizado (não pede token, não altera credenciais):

`PYTHONDONTWRITEBYTECODE=1 python3 tools/ci-reconcile.py observe --head 3565e4b756445c684484b6de6f7f55ec3284f599 --base 0f5276cd13601edc40cf15514ce220922ce21388 --checkout ea2ad84ed72279064648cfbe26a402c2e9f78c14 --pr 56`

O coletor recusa API truncada/paginação instável, identidades divergentes, duplicatas e gates faltantes. Um run não conclusivo/artefato expirado ou sem digest, job faltante/step não concluído é evidenciado como não aprovado. API indisponível bloqueia a observação. A política de merge permanece a do AGENTS.md; este WIP **não reduz execução nem substitui CI**, e não altera proteções. O próximo estudo deve reconciliar bytes dos artefatos, provar identidade dos checkouts por mecanismo confiável e validar filtros e um piloto de eventos sem perder gates; só então avaliar economia e duração.

## Testes

RED original (módulo de reconciliação inexistente) exit 1. Um erro de harness de paginação (matcher confundia per_page com page) também foi preservado, corrigido sem enfraquecer testes. GREEN 21/21 testes de reconciliação e 22/22 regressões Stage A. Resultado real de replay esperado: 18/19 workflows e 19/20 jobs, um workflow ausente e `merge_authorized=false`. Logs de testes com caminho absoluto do checkout substituído por <checkout>; hashes referem-se às versões sanitizadas. Não foram executadas operações físicas.

## CI da proposta de integração
A etapa aditiva do workflow `.github/workflows/ci-inventory.yml` executa somente o replay histórico (sem acesso à API live autenticada), verifica hashes, executa os 21 testes e compara o relatório byte a byte. Busca o objeto Git público exato do merge histórico apenas se ausente; indisponibilidade do objeto bloqueia a etapa. Os testes carregam o inventário do SHA histórico, não o inventário atual, para futuras alterações de workflows não mudarem o denominador da evidência PR #56. A verificação Stage A dos workflows atuais permanece intacta, com inventário atual regenerado. Não altera gates obrigatórios, permissões, triggers ou ações/etapas anteriores; não autoriza merge.

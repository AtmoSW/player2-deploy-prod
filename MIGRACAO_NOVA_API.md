# Passo a Passo: Atualização do Player para a Nova API (ds_api_publicador2)

Este documento descreve as etapas necessárias para gerar uma nova versão do `ds_player_2` que aponta para a nova API (`ds_api_publicador2`) e distribuir automaticamente essa atualização para todas as máquinas via GitHub Releases.

## Pré-requisitos
- Verificar se o código do `ds_player_2` já foi alterado para apontar a *Base URL* para a nova API.
- Garantir que a nova API (`ds_api_publicador2`) já está **100% online e funcional em produção**. Lembre-se que assim que a atualização for publicada, os players começarão a consumi-la imediatamente.

---

## Passo 1: Atualizar a Versão no `package.json`

O aplicativo Electron usa a versão definida no `package.json` para determinar quando há uma atualização disponível. Se a versão não for incrementada, os players existentes ignorarão a nova release.

1. Abra o arquivo `package.json` localizado na raiz do projeto `ds_player_2`.
2. Procure pelo atributo `"version"`.
3. Altere o valor incrementando a versão atual.
   - Exemplo: se estiver `"version": "2.10.99"`, altere para `"version": "2.11.0"`.

---

## Passo 2: Commitar as Alterações no Git

Após alterar o apontamento da API e incrementar a versão, salve (commit) essas alterações.

No terminal, na raiz do projeto, execute:
```bash
git add .
git commit -m "feat: Apontamento para a nova API ds_api_publicador2 e bump de versão"
```

---

## Passo 3: Enviar (Push) para a Branch de Publish

O repositório possui uma action de CI/CD configurada (`.github/workflows/deploy-prod.yml`). Esta action é ativada automaticamente com qualquer "push" recebido na branch **`publish-prod`**.

- **Se você já estiver trabalhando na branch `publish-prod`:**
  ```bash
  git push origin publish-prod
  ```

- **Se você estiver em outra branch (como `main` ou `master`):**
  Faça o merge (ou push) das suas alterações para a branch `publish-prod`.
  ```bash
  git checkout publish-prod
  git merge sua-branch-atual
  git push origin publish-prod
  ```

---

## Passo 4: Acompanhar o GitHub Actions

1. Acesse o repositório do player no GitHub: [https://github.com/AtmoSW/player2](https://github.com/AtmoSW/player2)
2. Acesse a aba **Actions**.
3. Você verá o processo chamado **"Build/release"** rodando (com um ícone amarelo de loading). O GitHub Actions começará a compilar simultaneamente os instaladores para Windows e Ubuntu.
4. Aguarde o processo ser finalizado (o ícone ficará verde). Se houver alguma falha, os logs mostrarão o erro.

---

## Passo 5: Como a Atualização é Distribuída aos Players Automáticamente

Após o GitHub Actions finalizar perfeitamente:

1. O CI gera e anexa os novos artefatos (.exe, AppImage) em uma nova **Release** (Versão) na página do GitHub.
2. Como o código do Electron implementa o **`electron-updater`**, os players ativos nos clientes periodicamente verificam o GitHub em busca de novas versões.
3. Ao detectarem que a versão publicada (ex. `2.11.0`) é maior que a versão atual instalada, eles iniciam o download da atualização **em segundo plano**.
4. Assim que a máquina do cliente reiniciar ou o App for fechado e reaberto, o `ds_player_2` subirá com o novo código e passará a se comunicar com a nova API (`ds_api_publicador2`).

# Companion for Kimai

Esta extensão não é oficial. [English version](../README.md).

Extensão de navegador (Chrome + Firefox) que melhora a página de **timesheet do Kimai**,
começando pelo recurso mais pedido: **uma barra “Iniciar timer rápido” logo acima dos registros**.

Funciona em qualquer instalação do Kimai (ex.: `https://kimai.example.com/pt_BR/timesheet/`).

## Sobre

O Companion for Kimai adiciona uma barra de Timer rápido à página do timesheet, um popup para gerenciar timers, agrupamento de lançamentos e temas que acompanham o sistema — feito para o uso diário em qualquer instalação do Kimai.

### Funcionalidades

- ⚡ Barra de Timer rápido acima dos registros — chega de procurar o botão de play;
- ▶ Widget "Agora" mostrando seu timer em execução de relance;
- ➕ Popup para iniciar timers, continuar o trabalho de hoje e reaproveitar entradas recentes;
- 📊 Estatísticas no popup com totais de hoje e da semana;
- 🗂 Agrupamento de lançamentos, com edição inline;
- ⌨ Atalhos de teclado para iniciar o timer padrão, parar e abrir o popup (Alt+Shift+P/S/K);
- 🎨 7 temas incluindo GNOME/Adwaita, com claro/escuro seguindo o sistema;
- 🔑 Login seguro por chave de API, guardada só no seu dispositivo — sem rastreamento nem coleta de dados.

### Transparência

Esta extensão é desenvolvida por terceiros (não fazemos parte da equipe do Kimai), o código é aberto e pode ser auditado. Não há nenhum rastreador e o uso é estritamente entre a extensão e sua instalação do Kimai.

### Bugs e Melhorias

Qualquer bug ou sugestão de melhoria, nos avise.

## Instalar (desenvolvimento)

### Google Chrome
1. Na pasta do projeto, rode **`npm run manifest:chrome`** (o `manifest.json` da raiz vem pronto para Firefox).
2. Acesse `chrome://extensions`.
3. Ative **Modo do desenvolvedor**.
4. **Carregar sem compactação** → selecione esta pasta (`companion-for-kimai`).
5. Abra `https://kimai.example.com/pt_BR/timesheet/` e use a barra acima dos registros.

### Firefox
1. O `manifest.json` da raiz já é a variante Firefox — sem passo extra.
2. Acesse `about:debugging#/runtime/this-firefox`.
3. **Carregar extensão temporária** → selecione o `manifest.json`.
4. Abra a página do timesheet. (Para distribuição final é preciso assinar na AMO.)

> Por que duas variantes? O Chrome MV3 exige `background.service_worker` e o
> Firefox sem suporte a isso exige `background.scripts` — o `worker.js` é o
> mesmo nos dois. O `check-pages` garante que as variantes só diferem nisso
> (+ versão mínima do Gecko).

## Instalar (produção — zip)

```bash
npm run build            # checks + tests + Chrome/Firefox ZIPs in dist/
npm run build:ci         # checks + ZIPs, sem testes funcionais (CI)
npm run build:chrome     # Chrome ZIP only (without checks)
npm run build:firefox    # Firefox ZIP only (without checks)
npm run manifest:chrome  # select the Chrome manifest for development
npm run manifest:firefox # select the Firefox manifest for development
```

Isso gera `dist/companion-for-kimai-chrome-<versão>.zip` e
`dist/companion-for-kimai-firefox-<versão>.zip`, cada um com o `manifest.json`
da sua variante, o `LICENSE` e somente os arquivos referenciados pelo manifest,
pelas páginas e pelo worker. O build falha se versões divergirem ou faltar um
arquivo necessário.

- **Chrome**: `chrome://extensions` → modo do desenvolvedor → arraste o zip
  da variante chrome (ou envie à Chrome Web Store).
- **Firefox**: `about:debugging#/runtime/this-firefox` → Load Temporary Add-on
  com o zip da variante firefox (ou envie à AMO para assinar).

## Como usar

1. Preencha **Descrição** (área maior, `Enter` inicia, `Shift+Enter` quebra linha),
   **Cliente / Projeto / Atividade** (digite para buscar; `Enter` confirma,
   `Esc` reverte). **Tags**: combobox com busca nas tags do sistema (Enter
   adiciona, Backspace remove a última) — as que não existirem são criadas.
2. Clique em **▶ Iniciar** (ou `Enter` na descrição). O timer aparece no topo
   da barra com cronômetro ao vivo.
3. Com timer rodando: ele aparece no widget **Agora**, logo abaixo do Timer
   rápido, com cronômetro ao vivo — pare por lá, no **Parar** de cada timer;
   clique no timer (ou no **✎**) para **editar** projeto, atividade, descrição
   e tags sem parar. A tabela recarrega sozinha.

## Compatibilidade

- `manifest_version: 3` sem worker de background: tudo roda no popup,
  na página de opções, na janela do tracker e nos content scripts.
- `browser_specific_settings.gecko.id` incluído (exigido pela AMO).
- Permissões enxutas: `storage` (sem alertas) e
  `optional_host_permissions` pedida só para o host do seu Kimai. O Firefox
  pede ainda `cookies` para abrir o Kimai no mesmo contêiner; a variante
  Chrome não inclui essa permissão. O content
  script usa `fetch` mesma-origem; o popup usa a origem configurada.
- Requer Firefox 121+.
- Testado contra o demo oficial (`demo.kimai.org`, Kimai 2.68.0) com login de sessão.

## Desenvolvimento

Sem build: edite `src/*` e recarregue a extensão. Convenções em
`docs/ARCHITECTURE.md` (módulos como IIFE publicando em `KE`, paletas em
`src/common/themes/`, camadas dados × UI). Registre mudanças em `CHANGELOG.md`
(em inglês) e espelhe em `CHANGELOG-PT_BR.md`.

```bash
npm test          # functional tests
npm run check     # syntax, page integration, and contrast checks
npm run build     # checks + tests + production ZIPs in dist/
npm run build:ci  # checks + production ZIPs, sem testes funcionais
```

## CI

O GitHub Actions executa o build das variantes Chrome e Firefox em push para
`main`, pull requests e tags `v*`. As duas zips ficam disponíveis como artifact
por 30 dias; o resumo da execução inclui a seção da versão correspondente em
`CHANGELOG.md`. Ao enviar uma tag `v*` igual à versão de `package.json`, cria
também um GitHub Release com os dois ZIPs anexados e as notas do changelog. Os
testes funcionais rodam localmente com `npm test`; no CI são executados
`npm run check` e o empacotamento via `npm run build:ci`.

## Licença

MIT.

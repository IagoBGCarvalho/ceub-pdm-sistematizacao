# KmEmDia — Controle de Manutenção Automotiva Preventiva

O **KmEmDia** é um Progressive Web App (PWA) mobile-first desenvolvido para motoristas que acompanham a manutenção preventiva do próprio veículo no dia a dia. O aplicativo centraliza a atualização do hodômetro e calcula automaticamente quanto falta, em quilometragem e em tempo, para a próxima troca de componentes como óleo, filtros, correias, rodízio de pneus e alinhamento, destacando visualmente os itens mais urgentes.

### Links do Projeto

- **Aplicativo em Produção (GitHub Pages):** https://iagobgcarvalho.github.io/ceub-pdm-sistematizacao/
- **Protótipo no Figma:** https://www.figma.com/design/OFuS1Np9VJUl7LkdAMY5ZU/KmEmDia?node-id=0-1&t=UHz7WaYV34VrIwZF-1

---

## Prévia das Telas

![Telas do KmEmDia no Figma](./images/KmEmDia.png)

---

## Arquitetura da Solução

Diante da restrição de login na plataforma Make, a implementação foi adaptada — com autorização docente — para uma arquitetura híbrida baseada em **PWA (HTML5, CSS3 e JavaScript puro)** integrado ao **Google Apps Script** ([Code.gs](./Code.gs)) utilizando o **Google Sheets** como banco de dados persistente.

```text
[ Celular Android / iOS ou Navegador ]
        │  PWA (HTML + CSS + JS hospedado no GitHub Pages)
        │  Requisições HTTP via fetch (GET e POST text/plain)
        ▼
[ Google Apps Script (Web App — Code.gs) ]
        │  doGet() e doPost() executando operações CRUD com LockService
        ▼
[ Planilha Google Sheets (KmEmDia_DB) ]
           Abas: "Veiculo" e "Manutencoes"
```

### Detalhes Técnicos

- **Persistência sem CORS preflight:** As requisições `POST` utilizam `Content-Type: text/plain;charset=utf-8` com payload JSON serializado, evitando bloqueios de *preflight* (`OPTIONS`) em Web Apps do Google Apps Script.
- **Referência da API (`Code.gs`):**
  - `doGet`: consulta um veículo pelo parâmetro `apelido` e retorna seus dados junto à lista de manutenções associadas.
  - `doPost`: executa as ações `create_veiculo`, `update_km`, `create`, `update` e `delete`.
- **Suporte multi-usuário leve:** Cada veículo possui um `veiculo_id` único na aba `Veiculo` e um `apelido` amigável (padrão inicial `mobi-iago`). O apelido ativo é persistido no `localStorage` do navegador, permitindo alternar entre veículos existentes ou cadastrar novos veículos isolando os registros de manutenção por `veiculo_id`.

---

## Funcionalidades e Regras de Negócio

### Operações Implementadas

- **Create (Cadastro):** Inclusão de novas manutenções vinculadas ao veículo ativo (`componente`, `km_na_ultima_troca`, `data_ultima_troca`, `vida_util_km` e `vida_util_meses`).
- **Read (Listagem e Resumo):** Exibição do veículo, indicadores consolidados na tela inicial e listagem de manutenções ordenada por prioridade.
- **Update (Edição):** Alteração dos dados de uma manutenção existente e atualização rápida do hodômetro diretamente na tela inicial (`update_km`).
- **Delete (Exclusão):** Remoção de registros mediante modal de confirmação explícita.
- **Troca e Cadastro de Veículo:** Modal dedicado para carregar outro veículo por apelido ou cadastrar um novo veículo.

### Monitoramento Duplo e Consolidação

Os cálculos são executados em tempo real no cliente (`app.js`) a partir do hodômetro atual e da data local do dispositivo:

- **Monitoramento por quilometragem (`vida_util_km > 0`):**
  - Calcula `proxima_troca_km`, `km_restante` e percentual de consumo para a barra de progresso (limitada visualmente entre 0% e 100%).
  - **Limiares:** `<= 0 km` (**Vencido**), `<= 1.000 km` (**Atenção**), `> 1.000 km` (**Em dia**).
- **Monitoramento por tempo (`vida_util_meses > 0` e `data_ultima_troca` preenchida):**
  - Interpreta a data `YYYY-MM-DD` em horário local (evitando desvios de fuso UTC) e soma os meses preservando o último dia válido do mês de destino.
  - Exibe em meses aproximados quando `|dias_restantes| >= 30` ou em dias exatos quando `< 30`.
  - **Limiares:** `<= 0 dias` (**Vencido**), `<= 60 dias` (**Atenção**), `> 60 dias` (**Em dia**).
- **Regra *"o que vencer primeiro"*:** O status final de cada componente assume a maior severidade entre quilometragem e tempo (`Vencido = 3`, `Atenção = 2`, `Em dia = 1`). A listagem ordena por severidade decrescente, desempatando pelo menor `km_restante` e menor `dias_restantes`.

### Decisões de UI/UX

- **Fidelidade ao Design System do Figma:** Tipografia `Inter`, layout mobile-first (`max-width: 480px`), paleta consistente (`#F5F7FA`, `#FFFFFF`, `#E2E8F0`, `#0F4C81`, `#1E293B`, `#64748B`) e cores semânticas restritas aos estados (`#16A34A`, `#D97706`, `#DC2626`).
- **Acessibilidade e Ergonomia Mobile:** Todos os botões, campos de entrada e itens da barra de navegação inferior respeitam `min-height: 48px`, conforme diretrizes do Material Design.
- **Heurísticas de Nielsen:**
  - *Visibilidade do status do sistema:* skeletons durante o carregamento inicial, bloqueio de botões com texto de estado (`Salvando...`, `Excluindo...`, `Carregando...`) e notificações *toast* de sucesso e erro.
  - *Prevenção de erros:* modal de confirmação antes da exclusão, validação de campos obrigatórios, alerta quando `km_na_ultima_troca` excede o hodômetro atual e bloqueio quando ambos os intervalos de vida útil são iguais a zero.

---

## Estrutura do Repositório

```text
ceub-pdm-sistematizacao/
├── index.html          # Estrutura SPA das 4 views, modais e metadados PWA
├── style.css           # Estilos mobile-first e Design System fiel ao Figma
├── app.js              # Regras de negócio, estado SPA e integração com a API
├── manifest.json       # Manifesto PWA (ícones, tema e modo standalone)
├── Code.gs             # Backend de referência implantado no Google Apps Script
├── icons/
│   ├── carro_180.png   # Ícone Apple Touch (iOS)
│   ├── carro_192.png   # Ícone PWA 192x192
│   ├── carro_512.png   # Ícone PWA 512x512
│   └── favicon.ico     # Favicon da aplicação
├── images/
│   ├── KmEmDia.png     # Exportação das telas prototipadas no Figma
│   └── KmEmDia.pdf     # Versão em PDF do protótipo no Figma
└── README.md           # Documentação do projeto
```

---

## Como Executar Localmente e Instalar no Celular (PWA)

### Execução Local

Na raiz do repositório, inicie um servidor HTTP estático:

```bash
python3 -m http.server 8000
```

Acesse `http://localhost:8000` no navegador. Para simular um dispositivo móvel no desktop, utilize o modo responsivo do DevTools (ex.: `390x844`).

### Instalação no Celular via GitHub Pages

Acesse `https://iagobgcarvalho.github.io/ceub-pdm-sistematizacao/` diretamente pelo navegador do smartphone:

- **Android (Google Chrome):** toque no menu (`⋮`) no canto superior direito e selecione **Adicionar à tela inicial** (ou **Instalar aplicativo**).
- **iOS (Safari):** toque no botão **Compartilhar** na barra inferior e selecione **Adicionar à Tela de Início**.

---

## Créditos Acadêmicos

- **Instituição:** Centro Universitário de Brasília (CEUB)
- **Curso:** Análise e Desenvolvimento de Sistemas (ADS)
- **Disciplina:** Programação para Dispositivos Móveis
- **Professor:** Romes Heriberto Pires de Araujo
- **Semestre:** 2026/02
- **Autor:** Iago Batista Gomes de Carvalho

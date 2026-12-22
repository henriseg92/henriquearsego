# Welcome to your Lovable project

## Project info

**URL**: https://lovable.dev/projects/REPLACE_WITH_PROJECT_ID

## How can I edit this code?

There are several ways of editing your application.

**Use Lovable**

Simply visit the [Lovable Project](https://lovable.dev/projects/REPLACE_WITH_PROJECT_ID) and start prompting.

Changes made via Lovable will be committed automatically to this repo.

**Use your preferred IDE**

If you want to work locally using your own IDE, you can clone this repo and push changes. Pushed changes will also be reflected in Lovable.

The only requirement is having Node.js & npm installed - [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating)

Follow these steps:

```sh
# Step 1: Clone the repository using the project's Git URL.
git clone <YOUR_GIT_URL>

# Step 2: Navigate to the project directory.
cd <YOUR_PROJECT_NAME>

# Step 3: Install the necessary dependencies.
npm i

# Step 4: Start the development server with auto-reloading and an instant preview.
npm run dev
```

**Edit a file directly in GitHub**

- Navigate to the desired file(s).
- Click the "Edit" button (pencil icon) at the top right of the file view.
- Make your changes and commit the changes.

**Use GitHub Codespaces**

- Navigate to the main page of your repository.
- Click on the "Code" button (green button) near the top right.
- Select the "Codespaces" tab.
- Click on "New codespace" to launch a new Codespace environment.
- Edit files directly within the Codespace and commit and push your changes once you're done.

## What technologies are used for this project?

This project is built with:

- Vite
- TypeScript
- React
- shadcn-ui
- Tailwind CSS

## How can I deploy this project?

Simply open [Lovable](https://lovable.dev/projects/REPLACE_WITH_PROJECT_ID) and click on Share -> Publish.

## Can I connect a custom domain to my Lovable project?

Yes, you can!

To connect a domain, navigate to Project > Settings > Domains and click Connect Domain.

Read more here: [Setting up a custom domain](https://docs.lovable.dev/features/custom-domain#custom-domain)

## Painel de acessos (/admin)

Mostra visitas, cliques, scroll, origem e contatos. O próprio servidor do site (`server/`) recebe os dados e grava em SQLite. Não usa cookies para visitantes nem grava IP.

**No EasyPanel**, antes de publicar:

1. Em *Environment*, crie `ADMIN_PASSWORD` com uma senha longa.
2. Em *Mounts*, adicione um volume com o caminho `/data`. Sem ele, os dados somem a cada deploy.
3. Mantenha o domínio apontando para a porta 80 e uma única réplica.

**No seu computador:** copie `.env.example` para `.env.local` e rode `npm run dev`. O painel fica em `http://localhost/admin` e os dados de teste em `data/dev.db`.

## Resultados da Pittol (/dashboard/pittol)

Todo dia, depois das 6h de Brasília, o servidor busca os dados até ontem na VTEX, no Google Ads, no Meta Ads e no GA4 e grava em SQLite, no mesmo volume `/data`. A primeira busca traz 180 dias (da VTEX, 460, para comparar a receita com as mesmas datas do ano anterior); as seguintes refazem os últimos 14, porque pedidos são cancelados e conversões são atribuídas depois. Se uma fonte falhar, as outras seguem e ela tenta de novo em uma hora.

Os criativos do Meta vêm por anúncio, com 90 dias na primeira busca. As duas listas olham sempre os últimos 7 dias e só os ativos: os que gastaram mais de R$ 5 sem vender e os de maior ROAS com 3 compras ou mais. As imagens são carregadas do Meta, e o endereço delas é renovado a cada coleta.

Os anúncios dos concorrentes chegam por `POST /api/pittol/rivals`, com o login do painel: o Claude busca os principais de cada marca na Biblioteca de Anúncios quando alguém pede, e os envia já classificados (oferta, categoria, formato, gancho e destino). A API do Meta não libera anúncios comerciais do Brasil para o servidor.

O saldo do Google Ads e do Meta Ads é lido de hora em hora com os mesmos acessos. A duração estimada é o saldo dividido pelo gasto médio dos últimos 7 dias.

O mapa "Quem traz e quem fecha a venda" cruza, no GA4, a origem da primeira visita do cliente com a da visita em que ele comprou, com 90 dias na primeira busca. As visitas do meio não aparecem: para isso seria preciso exportar o GA4 para o BigQuery.

Em "De onde vêm as sessões", o tráfego dos anúncios do Meta aparece num canal só, porque o Analytics não reconhece as UTMs e o espalha por vários. Campanhas que não estão na conta de anúncios conectada aparecem separadas, como "Meta Ads de outra conta".

Da VTEX ficam só as somas por dia, situação e forma de pagamento. Nenhum dado de cliente é gravado.

**Para conectar**, preencha as variáveis de `.env.example` no EasyPanel, em *Environment*. Cada fonte começa a funcionar quando as dela estiverem completas; o painel mostra o que falta.

- **VTEX:** a chave precisa de um perfil que possa ver pedidos (OMS).
- **Meta:** crie um usuário do sistema no Gerenciador de Negócios, dê a ele acesso de leitura à conta de anúncios e gere um token com `ads_read`, sem validade.
- **Google:** no Google Cloud, deixe o app OAuth em *Em produção* (em *Teste*, o acesso vence a cada 7 dias) e crie um cliente do tipo *App para computador*. Preencha as variáveis do Google no `.env.local`, menos `GOOGLE_REFRESH_TOKEN`, e rode `npm run google-token`: ele abre o navegador, testa o Ads e o Analytics, grava o acesso e copia as linhas para colar no EasyPanel. Rodar de novo só testa e copia; para trocar o acesso, use `npm run google-token -- --novo`. Se você tem uma pasta com `client_secret.json` e `developer_token.txt`, passe o caminho dela: `npm run google-token -- <pasta>`.

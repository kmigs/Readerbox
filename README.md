# Exemplo de servidor para Letterbox de Livros (Node + Express + SQLite)

Este é um servidor simples que armazena reviews/livros em um banco SQLite local.

Requisitos:
- Node.js (recomendado v18+)

Instalação (PowerShell):

```powershell
cd "c:\Users\miguel.oliveira\Desktop\Site Livros\server"
npm install
npm start
```

O servidor iniciará em `http://localhost:3000` por padrão.

Endpoints:
- `GET /api/health` — verifica se o servidor está no ar.
- `GET /api/reviews` — retorna todas as reviews armazenadas (ordenadas por data, mais recentes primeiro).
- `GET /api/reviews/author/:nickname` — retorna todas as reviews de um autor específico (ex: `/api/reviews/author/miguel`).
- `POST /api/reviews` — envia um único review (JSON) com campo `id` obrigatório.
- `POST /api/reviews/bulk` — envia um array de reviews (JSON) para inserir/atualizar em lote.

Observações:
- O servidor permite payloads maiores (`limit: 20mb`) para suportar imagens em base64. Para produção, prefira armazenar imagens em um serviço de arquivos (S3, Blob storage) ou usar `IndexedDB` para clientes locais.
- O banco SQLite (`reviews.db`) é criado automaticamente na pasta do servidor.

Exemplo de body (cada review):
```json
{
  "id": "unique-id-123",
  "title": "Título do Livro",
  "genre": "Ficção",
  "released": "2023-05-01",
  "started": "2023-06-01",
  "finished": "2023-06-10",
  "review": "Gostei muito...",
  "rating": 5,
  "author": "miguel",
  "cover": "data:image/jpeg;base64,..."
}
```

**Nota sobre `author`**: Será preenchido automaticamente com o nickname do usuário no frontend. Quando você envia, inclua este campo (caso contrário, será salvo como "Anônimo").

Como usar com o frontend (`index.html`):
- No frontend, use a função `pushAllToServer(apiUrl)` (essa função já está adicionada no `index.html`) e passe a base URL do servidor (por exemplo: `http://localhost:3000`). Ela chama `POST /api/reviews/bulk`.

Segurança:
- Este exemplo não possui autenticação. Para permitir que amigos postem reviews publicamente, implemente alguma forma de autenticação (API key, OAuth, ou um simples token temporário), valide/limite tamanho e sanitize entradas antes de salvar em produção.

Deploy / Postgres (Supabase) & Vercel
-----------------------------------
- O servidor agora suporta dois modos de armazenamento:
  - SQLite (padrão) — útil para desenvolvimento local.
  - Postgres — quando a variável de ambiente `DATABASE_URL` estiver definida e o pacote `pg` instalado.
- Para usar Postgres (ex.: Supabase):
  1. Configure um banco Postgres (Supabase é recomendado para protótipos).
  2. Na instância onde o servidor rodará, defina `DATABASE_URL` apontando para o banco.
  3. Instale dependências e inicie normalmente: `npm install` e `npm start`.

- Vercel: se você planeja usar funções serverless do Vercel, considere **não** usar SQLite lá (filesystem é efêmero). Duas opções seguras:
  1. Deploy das rotas como Serverless Functions no Vercel e use um banco gerenciado (Supabase/Postgres) com `DATABASE_URL` configurado nas Environment Variables do projeto Vercel.
  2. Use Supabase (Postgres + Storage) e chame os endpoints do Supabase diretamente do frontend (ou crie funções serverless que atuem como proxies).

Recomendações sobre imagens
--------------------------
- Não armazene muitas imagens em base64 diretamente no banco; prefira uploads para um storage (Supabase Storage, S3) e salvar apenas a URL da imagem no campo `data`/`cover`.

Exemplo rápido (local):
```powershell
cd "c:\Users\miguel.oliveira\Desktop\Site Livros\server"
npm install
npm start
```

Se quiser que eu converta este servidor para um conjunto de Serverless Functions (Vercel) ou gerar um exemplo que usa Supabase diretamente, diga qual opção prefere e eu faço os ajustes.

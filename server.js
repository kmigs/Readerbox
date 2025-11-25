const express = require('express');
const path = require('path');
const fs = require('fs');
const cors = require('cors');
// sqlite3 for local dev; pg for Postgres when DATABASE_URL is provided
let sqlite3 = null;
let pg = null;
try{ sqlite3 = require('sqlite3'); }catch(e){ /* sqlite3 not installed */ }
try{ pg = require('pg'); }catch(e){ /* pg not installed */ }

// ======================================================
// SERVIDOR DE REVIEWS - LETTERBOX DE LIVROS
// ======================================================
// Este é um servidor Node.js com Express + SQLite que:
// 1. Armazena reviews (livros + avaliações) em um banco SQLite
// 2. Fornece endpoints para criar, ler, e buscar reviews
// 3. Permite filtrar reviews por autor (nickname)
// 4. Suporta operações em lote (bulk) para sincronização de múltiplos registros
// ======================================================

const app = express();

app.use(cors());
// Permite payloads maiores para armazenar imagens em base64
app.use(express.json({limit: '20mb'}));

// Choose backend: Postgres when DATABASE_URL is present and `pg` is available,
// otherwise fallback to local SQLite (sqlite3).
const USE_POSTGRES = !!process.env.DATABASE_URL && !!pg;
let db = null;
let pgPool = null;

if(USE_POSTGRES){
  console.log('Inicializando backend com Postgres (DATABASE_URL detectada)');
  const { Pool } = pg;
  pgPool = new Pool({ connectionString: process.env.DATABASE_URL });
  (async ()=>{
    const create = `CREATE TABLE IF NOT EXISTS reviews (
      id TEXT PRIMARY KEY,
      title TEXT,
      author TEXT,
      data JSONB,
      created_at TIMESTAMPTZ DEFAULT now()
    )`;
    try{ await pgPool.query(create); }catch(err){ console.error('Erro ao criar tabela Postgres:', err); }
  })();
} else {
  console.log('Inicializando backend com SQLite (fallback)');
  if(!sqlite3) throw new Error('sqlite3 não está disponível. Instale dependência ou configure DATABASE_URL');
  const DB_FILE = path.join(__dirname, 'reviews.db');
  db = new sqlite3.Database(DB_FILE, (err)=>{
    if(err) return console.error('DB error', err);
    console.log('SQLite aberto em', DB_FILE);
  });
  db.serialize(()=>{
    db.run(`CREATE TABLE IF NOT EXISTS reviews (
      id TEXT PRIMARY KEY,
      title TEXT,
      author TEXT,
      data TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )`);
  });
}

// GET all reviews
// Retorna todas as reviews armazenadas no servidor, ordenadas por data (mais recentes primeiro)
app.get('/api/reviews', async (req, res)=>{
  try{
    if(USE_POSTGRES){
      const { rows } = await pgPool.query('SELECT id, title, author, data, created_at FROM reviews ORDER BY created_at DESC');
      return res.json(rows);
    }
    db.all('SELECT id, title, author, data, created_at FROM reviews ORDER BY created_at DESC', [], (err, rows)=>{
      if(err) return res.status(500).json({error: err.message});
      const parsed = rows.map(r=>{
        let parsedData = null;
        try{ parsedData = JSON.parse(r.data); }catch(e){ parsedData = r.data }
        return {id: r.id, title: r.title, author: r.author, data: parsedData, created_at: r.created_at};
      });
      res.json(parsed);
    });
  }catch(err){ console.error(err); res.status(500).json({error: err.message}); }
});

// GET reviews by author
// Busca todas as reviews de um autor específico usando seu nickname
// Exemplo: GET /api/reviews/author/miguel
app.get('/api/reviews/author/:nickname', async (req, res)=>{
  const nickname = req.params.nickname;
  try{
    if(USE_POSTGRES){
      const { rows } = await pgPool.query('SELECT id, title, author, data, created_at FROM reviews WHERE author = $1 ORDER BY created_at DESC', [nickname]);
      return res.json(rows);
    }
    db.all('SELECT id, title, author, data, created_at FROM reviews WHERE author = ? ORDER BY created_at DESC', [nickname], (err, rows)=>{
      if(err) return res.status(500).json({error: err.message});
      const parsed = rows.map(r=>{
        let parsedData = null;
        try{ parsedData = JSON.parse(r.data); }catch(e){ parsedData = r.data }
        return {id: r.id, title: r.title, author: r.author, data: parsedData, created_at: r.created_at};
      });
      res.json(parsed);
    });
  }catch(err){ console.error(err); res.status(500).json({error: err.message}); }
});

// POST single review
// Insere ou atualiza uma review individual
// Espera JSON com {id, title, author, cover, rating, review, ...}
app.post('/api/reviews', async (req, res)=>{
  const item = req.body;
  if(!item || !item.id) return res.status(400).json({error:'Payload inválido: precisa conter objeto com campo id.'});
  try{
    if(USE_POSTGRES){
      const q = `INSERT INTO reviews (id,title,author,data,created_at) VALUES ($1,$2,$3,$4,now()) ON CONFLICT (id) DO UPDATE SET title=EXCLUDED.title, author=EXCLUDED.author, data=EXCLUDED.data, created_at=EXCLUDED.created_at`;
      await pgPool.query(q, [item.id, item.title||'', item.author||'Anônimo', item]);
      return res.json({ok:true, upserted:true});
    }
    const stmt = db.prepare('INSERT OR REPLACE INTO reviews (id,title,author,data) VALUES (?,?,?,?)');
    stmt.run(item.id, item.title||'', item.author||'Anônimo', JSON.stringify(item), function(err){
      if(err) return res.status(500).json({error:err.message});
      res.json({ok:true, inserted: this.changes});
    });
  }catch(err){ console.error(err); res.status(500).json({error: err.message}); }
});

// POST bulk (array)
// Insere múltiplas reviews de uma só vez (útil para sincronização/export)
// Espera um array JSON com múltiplas reviews
app.post('/api/reviews/bulk', async (req, res)=>{
  const arr = req.body;
  if(!Array.isArray(arr)) return res.status(400).json({error:'Array esperado'});
  try{
    if(USE_POSTGRES){
      const values = [];
      const placeholders = arr.map((item, idx)=>{
        if(!item.id) item.id = (Date.now().toString(36)+Math.random().toString(36).slice(2,7));
        const base = 4*idx;
        values.push(item.id, item.title||'', item.author||'Anônimo', item);
        return `($${base+1},$${base+2},$${base+3},$${base+4})`;
      }).join(',');
      const q = `INSERT INTO reviews (id,title,author,data,created_at) VALUES ${placeholders} ON CONFLICT (id) DO UPDATE SET title=EXCLUDED.title, author=EXCLUDED.author, data=EXCLUDED.data, created_at=EXCLUDED.created_at`;
      await pgPool.query(q, values);
      return res.json({ok:true, inserted: arr.length});
    }
    const stmt = db.prepare('INSERT OR REPLACE INTO reviews (id,title,author,data) VALUES (?,?,?,?)');
    let inserted = 0;
    db.serialize(()=>{
      db.run('BEGIN TRANSACTION');
      for(const item of arr){
        if(!item.id) item.id = (Date.now().toString(36)+Math.random().toString(36).slice(2,7));
        stmt.run(item.id, item.title||'', item.author||'Anônimo', JSON.stringify(item));
        inserted++;
      }
      db.run('COMMIT');
      stmt.finalize();
      res.json({ok:true, inserted});
    });
  }catch(err){ console.error(err); res.status(500).json({error: err.message}); }
});

// GET health check
// Endpoint simples para verificar se o servidor está ativo
app.get('/api/health', (req,res)=>res.json({ok:true, time: new Date()}));

const PORT = process.env.PORT || 3000;
app.listen(PORT, ()=>{
  console.log('Server rodando em http://localhost:'+PORT);
  console.log('Backend modo:', USE_POSTGRES ? 'Postgres' : 'SQLite');
  console.log('Use GET /api/reviews para buscar todas as reviews');
  console.log('Use GET /api/reviews/author/[nickname] para buscar reviews de um autor');
  console.log('Use POST /api/reviews com JSON para adicionar uma review');
  console.log('Use POST /api/reviews/bulk com array JSON para adicionar múltiplas reviews');
});

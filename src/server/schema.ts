import type { Db } from './db.ts'

export { semear } from './semente.ts'

export function criarTabelas(db: Db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS evento (
      seq INTEGER PRIMARY KEY,
      id TEXT NOT NULL UNIQUE,
      tipo TEXT NOT NULL CHECK (tipo IN ('pagina','produto','carrinho','checkout','compra')),
      visitante TEXT,
      em INTEGER NOT NULL,
      recebido_em INTEGER NOT NULL,
      caminho TEXT, fonte TEXT, midia TEXT, campanha TEXT, referencia TEXT, produto TEXT,
      pedido TEXT UNIQUE,
      valor INTEGER CHECK (valor > 0),
      cliente TEXT,
      teste INTEGER NOT NULL DEFAULT 0 CHECK (teste IN (0, 1)),
      CHECK ((tipo = 'compra') = (pedido IS NOT NULL AND valor IS NOT NULL)),
      CHECK (tipo = 'compra' OR visitante IS NOT NULL)
    );
    CREATE INDEX IF NOT EXISTS evento_periodo ON evento (teste, em);
    CREATE INDEX IF NOT EXISTS evento_visitante ON evento (visitante);
    CREATE INDEX IF NOT EXISTS evento_recebido ON evento (recebido_em);
    -- Só a contagem: o conteúdo recusado nunca é gravado.
    CREATE TABLE IF NOT EXISTS descarte (
      dia TEXT NOT NULL,
      motivo TEXT NOT NULL CHECK (motivo IN ('repetido','formato','campo','pessoal','relogio')),
      total INTEGER NOT NULL CHECK (total > 0),
      PRIMARY KEY (dia, motivo)
    );
    CREATE TABLE IF NOT EXISTS anotacao (
      id INTEGER PRIMARY KEY,
      dia TEXT NOT NULL CHECK (dia LIKE '____-__-__'),
      tipo TEXT NOT NULL CHECK (tipo IN ('campanha','preco','site','externo')),
      texto TEXT NOT NULL CHECK (length(texto) BETWEEN 1 AND 120)
    );
    CREATE INDEX IF NOT EXISTS anotacao_dia ON anotacao (dia);
  `)
}

import { useState } from 'react'
import type { Recibo } from '../../server/eventos.ts'
import type { Coleta as Dados } from '../../server/relatorios.ts'
import { diaCurto } from '../formatos.ts'
import { api, useDados } from '../kit/api.ts'
import { Barras } from '../kit/graficos.tsx'
import { numero } from '../kit/formato.ts'
import { avisar, Botao, Campo, Cartao, Estado, Numeros, Tabela, tentar, Topo } from '../kit/ui.tsx'

const MOTIVO: Record<string, string> = { repetido: 'Repetido', formato: 'Formato inválido', campo: 'Campo não aceito', pessoal: 'Dado pessoal', relogio: 'Relógio errado' }
const TAG = `<script defer src="https://analytics.example.com/api/coletor.js"></script>`
const USO = `coletor.registrar('produto', { produto: 'serra-250' })
coletor.registrar('carrinho', { produto: 'serra-250' })
coletor.registrar('checkout')

coletor.recusar()   // para e esquece
coletor.visitante() // vai com o pedido, ou nulo`
const exemplo = () => JSON.stringify({ id: `ensaio-${Date.now()}`, tipo: 'compra', visitante: null, em: Date.now(), pedido: 'A-1042', valor: 8900, email: 'ana@example.com' }, null, 2)

function Ensaio() {
  const [texto, setTexto] = useState(exemplo)
  const [veredito, setVeredito] = useState<{ ok: boolean; texto: string } | null>(null)
  const testar = async () => {
    let evento: unknown
    try { evento = JSON.parse(texto) } catch { return setVeredito({ ok: false, texto: 'Não é um JSON válido' }) }
    await tentar(async () => {
      const r = await api<Recibo & { ignorado?: boolean }>('/api/eventos?ensaio=1', 'POST', { eventos: [evento] })
      setVeredito(r.ignorado ? { ok: false, texto: 'Ignorado: seu navegador pede para não ser rastreado' }
        : r.recusados[0] ? { ok: false, texto: `Recusado. ${r.recusados[0].detalhe}` } : r.repetidos ? { ok: false, texto: 'Repetido: já foi recebido' } : { ok: true, texto: 'Seria aceito' })
    })
  }
  return (
    <Cartao titulo="Testar um evento" acao={<Botao pequeno tipo="primario" onClick={testar}>Testar</Botao>}>
      <textarea className="codigo" aria-label="Evento em JSON" rows={10} spellCheck={false} value={texto} onChange={(e) => { setTexto(e.target.value); setVeredito(null) }} />
      <p role="status" className={`veredito ${veredito ? (veredito.ok ? 'tom-bom' : 'tom-ruim') : 'mudo'}`}>{veredito?.texto ?? 'Nada é gravado.'}</p>
    </Cartao>
  )
}

function Esquecer({ aoFim }: { aoFim: () => void }) {
  const [id, setId] = useState('')
  const [certeza, setCerteza] = useState(false)
  const apagar = async () => {
    setCerteza(false)
    if (await tentar(async () => {
      const r = await api<{ apagados: number; pedidos: number }>(`/api/visitantes/${encodeURIComponent(id.trim())}`, 'DELETE')
      avisar(`${numero(r.apagados)} eventos apagados, ${numero(r.pedidos)} pedidos desligados`)
    })) { setId(''); aoFim() }
  }
  return (
    <Cartao titulo="Esquecer um visitante">
      <Campo rotulo="Identificador" dica="A navegação é apagada. Os pedidos ficam, sem visitante nem cliente.">{(c) => <input id={c} value={id} onChange={(e) => { setId(e.target.value); setCerteza(false) }} />}</Campo>
      <div className="linha-flex acima">{certeza ? <><Botao tipo="perigo" onClick={apagar}>Apagar de vez</Botao><Botao tipo="fantasma" onClick={() => setCerteza(false)}>Cancelar</Botao></> : <Botao disabled={!id.trim()} onClick={() => setCerteza(true)}>Esquecer</Botao>}</div>
    </Cartao>
  )
}

export function Coleta() {
  const dados = useDados<Dados>('/api/coleta')
  const c = dados.dados
  const soma = (k: 'aceitos' | 'repetidos' | 'recusados' | 'atrasados') => c!.linhas.reduce((s, l) => s + l[k], 0)
  const copiar = () => tentar(() => navigator.clipboard.writeText(TAG), 'Copiado')
  return (
    <>
      <Topo titulo="Coleta" sub="Últimos 14 dias" />
      <Estado {...dados}>{c && <>
        <Numeros itens={[
          { rotulo: 'Aceitos', valor: numero(soma('aceitos')) }, { rotulo: 'Repetidos', valor: numero(soma('repetidos')), nota: 'descartados' },
          { rotulo: 'Recusados', valor: numero(soma('recusados')), nota: 'só a contagem fica' }, { rotulo: 'Depois do fechamento', valor: numero(soma('atrasados')), nota: 'mudaram um dia fechado' },
        ]} />
        <div className="grade g2">
          <Cartao titulo="Instalar" acao={<Botao pequeno onClick={copiar}>Copiar</Botao>}><pre className="codigo">{TAG}</pre><pre className="codigo acima">{USO}</pre></Cartao>
          <Ensaio />
        </div>
        <div className="grade g2">
          <Cartao titulo="Por dia"><Tabela linhas={c.linhas} chave={(l) => l.dia} colunas={[
            { titulo: 'Dia', ver: (l) => diaCurto(l.dia) }, { titulo: 'Aceitos', num: true, ver: (l) => numero(l.aceitos) },
            { titulo: 'Repetidos', num: true, ver: (l) => numero(l.repetidos) }, { titulo: 'Recusados', num: true, ver: (l) => numero(l.recusados) }, { titulo: 'Atrasados', num: true, ver: (l) => numero(l.atrasados) },
          ]} /></Cartao>
          <div className="grade pilha">
            <Cartao titulo="Por que não entraram">{Object.keys(c.motivos).length ? <Barras formato={numero} itens={Object.entries(c.motivos).sort((a, b) => b[1] - a[1]).map(([m, n]) => ({ rotulo: MOTIVO[m] ?? m, valor: n }))} /> : <p className="mudo">Tudo entrou.</p>}</Cartao>
            <Esquecer aoFim={() => void dados.recarregar()} />
          </div>
        </div>
      </>}</Estado>
    </>
  )
}

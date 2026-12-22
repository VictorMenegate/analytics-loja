export interface Janela {
  localStorage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>
  navigator: { globalPrivacyControl?: boolean; doNotTrack?: string | null }
  location: { pathname: string; search: string; hostname: string }
  document: { referrer: string }
  crypto: Pick<Crypto, 'getRandomValues'>
}
export interface Opcoes {
  /** Entrega o lote. Precisa rejeitar em falha temporária, para a fila tentar de novo. */
  enviar: (corpo: { eventos: object[] }) => Promise<unknown>
  agora?: () => number
  prefixo?: string
  exigirAceite?: boolean
}
export type Coletor = ReturnType<typeof coletor>

/**
 * O snippet inteiro. É servido com `toString()` em /api/coletor.js e chamado direto pela
 * loja-teste: por isso não pode usar nada de fora do próprio corpo.
 */
export function coletor(janela: Janela, opcoes: Opcoes) {
  const guarda = janela.localStorage
  const agora = opcoes.agora || Date.now
  const novoId = () => Array.from(janela.crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, '0')).join('')
  const podeColetar = () => {
    if (janela.navigator.globalPrivacyControl || janela.navigator.doNotTrack === '1') return false
    const escolha = guarda.getItem('coletor:escolha')
    return escolha === 'sim' || (escolha !== 'nao' && !opcoes.exigirAceite)
  }
  const fila = (): { id: string }[] => JSON.parse(guarda.getItem('coletor:fila') || '[]')
  let enviando = false

  async function enviarFila(): Promise<void> {
    const lote = fila().slice(0, 50)
    if (enviando || !lote.length || !podeColetar()) return
    enviando = true
    try {
      await opcoes.enviar({ eventos: lote })
      // Só sai da fila o que foi entregue. Reenvio repete o id, e o servidor descarta o repetido.
      const idos = lote.map((e) => e.id)
      guarda.setItem('coletor:fila', JSON.stringify(fila().filter((e) => !idos.includes(e.id))))
    } catch { return } finally { enviando = false }
    return enviarFila()
  }

  const visitante = () => {
    if (!podeColetar()) return null
    let id = guarda.getItem('coletor:visitante')
    if (!id) guarda.setItem('coletor:visitante', id = (opcoes.prefixo || '') + novoId())
    return id
  }

  function registrar(tipo: 'pagina' | 'produto' | 'carrinho' | 'checkout', dados?: { produto?: string }) {
    const quem = visitante()
    if (!quem) return Promise.resolve()
    const busca = new URLSearchParams(janela.location.search)
    const evento: Record<string, unknown> = { id: novoId(), tipo, visitante: quem, em: agora(), caminho: janela.location.pathname, ...dados }
    for (const [campo, utm] of [['fonte', 'utm_source'], ['midia', 'utm_medium'], ['campanha', 'utm_campaign']] as const) {
      const v = busca.get(utm)
      if (v) evento[campo] = v.slice(0, 80)
    }
    try {
      const host = new URL(janela.document.referrer).hostname
      if (host !== janela.location.hostname) evento.referencia = host
    } catch { /* sem referência */ }
    guarda.setItem('coletor:fila', JSON.stringify([...fila(), evento].slice(-200)))
    return enviarFila()
  }

  return {
    registrar,
    enviarFila,
    visitante,
    aceitar: () => guarda.setItem('coletor:escolha', 'sim'),
    /** Para de coletar e esquece tudo o que estava no navegador. Devolve o identificador que existia. */
    recusar: () => {
      const id = guarda.getItem('coletor:visitante')
      guarda.setItem('coletor:escolha', 'nao')
      guarda.removeItem('coletor:visitante')
      guarda.removeItem('coletor:fila')
      return id
    },
  }
}

/** O arquivo que a loja inclui com uma tag script. */
export const arquivoDoColetor = () => `(function(){
var tag=document.currentScript,destino=new URL('eventos',tag.src).href;
window.coletor=(${coletor.toString()})(window,{
exigirAceite:tag.dataset.aceite==='exigir',
enviar:function(corpo){return fetch(destino,{method:'POST',keepalive:true,credentials:'omit',headers:{'content-type':'application/json'},body:JSON.stringify(corpo)}).then(function(r){if(r.status>=500||r.status===429)throw new Error('tentar depois')})}
});
window.coletor.registrar('pagina');
window.addEventListener('online',function(){window.coletor.enviarFila()});
})();
`

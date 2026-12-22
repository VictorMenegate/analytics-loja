import { somarDias } from '../core/tempo.ts'
import { faixa } from './formatos.ts'
import { ir, useRota } from './kit/rota.ts'
import { Botao } from './kit/ui.tsx'

/** O período mora na URL: dá para recarregar e mandar o link. */
export function usePeriodo() {
  const { caminho, busca } = useRota()
  const dias = ['7', '14', '28'].includes(busca.get('dias') ?? '') ? Number(busca.get('dias')) : 7
  const ate = busca.get('ate')
  const consulta = `dias=${dias}${ate ? `&ate=${encodeURIComponent(ate)}` : ''}`
  return { dias, consulta, trocar: (d: number, fim?: string) => ir(`${caminho}?dias=${d}${fim ? `&ate=${fim}` : ''}`) }
}

export interface Escolha { periodo: { de: string; ate: string }; anterior: { de: string; ate: string }; minimo: string; ultimo: string }

export function BarraPeriodo({ p, escolha, semBase }: { p: ReturnType<typeof usePeriodo>; escolha?: Escolha; semBase?: boolean }) {
  const mover = (n: number) => { const fim = somarDias(escolha!.periodo.ate, n * p.dias); p.trocar(p.dias, fim >= escolha!.ultimo ? undefined : fim) }
  return (
    <div className="periodo">
      <div className="segmento" role="group" aria-label="Tamanho do período">
        {[7, 14, 28].map((d) => <button type="button" key={d} aria-pressed={d === p.dias} onClick={() => p.trocar(d)}>{d} dias</button>)}
      </div>
      <div className="passos">
        <Botao pequeno aria-label="Período anterior" disabled={!escolha || somarDias(escolha.periodo.ate, -p.dias) < escolha.minimo} onClick={() => mover(-1)}>‹</Botao>
        <span>{escolha ? <><b>{faixa(escolha.periodo)}</b>{!semBase && <small>contra {faixa(escolha.anterior)}</small>}</> : '…'}</span>
        <Botao pequeno aria-label="Período seguinte" disabled={!escolha || escolha.periodo.ate >= escolha.ultimo} onClick={() => mover(1)}>›</Botao>
      </div>
    </div>
  )
}

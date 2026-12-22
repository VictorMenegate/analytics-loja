import { fecharSoma } from './fechar.ts'
import { receitaTotal, type Base } from './resumo.ts'

export interface Fator { a: number; b: number }

function permutacoes<T>(itens: T[]): T[][] {
  if (itens.length <= 1) return [itens]
  return itens.flatMap((x, i) => permutacoes([...itens.slice(0, i), ...itens.slice(i + 1)]).map((r) => [x, ...r]))
}

/**
 * Quanto cada fator contribuiu para a mudança do produto de todos eles.
 * É o valor de Owen: a média do efeito de trocar cada fator de `a` para `b` em todas as ordens
 * possíveis, com os fatores do mesmo grupo sempre juntos. A soma é a mudança inteira, a ordem
 * não importa, e abrir um grupo em partes não altera o total dele.
 */
export function contribuicoes(grupos: Fator[][]): number[][] {
  const saida = grupos.map((g) => g.map(() => 0))
  const doGrupo = grupos.map((g) => permutacoes(g.map((_, i) => i)))
  for (const ordem of permutacoes(grupos.map((_, i) => i))) {
    ordem.forEach((g, posicao) => {
      // Produto dos outros grupos: os que já trocaram valem `b`, os demais `a`.
      let fora = 1
      ordem.forEach((h, n) => { if (h !== g) for (const f of grupos[h]!) fora *= n < posicao ? f.b : f.a })
      for (const interna of doGrupo[g]!) {
        const atual = grupos[g]!.map((f) => f.a)
        let antes = atual.reduce((p, v) => p * v, fora)
        for (const i of interna) {
          atual[i] = grupos[g]![i]!.b
          const depois = atual.reduce((p, v) => p * v, fora)
          saida[g]![i]! += (depois - antes) / doGrupo[g]!.length
          antes = depois
        }
      }
    })
  }
  const ordens = permutacoes(grupos.map((_, i) => i)).length
  return saida.map((g) => g.map((v) => v / ordens))
}

/** Taxa sem denominador não mudou nada: repete a do outro período, para não culpar um número que não existe. */
function taxa(numA: number, denA: number, numB: number, denB: number): Fator {
  const a = denA > 0 ? numA / denA : null
  const b = denB > 0 ? numB / denB : null
  return { a: a ?? b ?? 1, b: b ?? a ?? 1 }
}

export interface Decomposicao {
  antes: number
  depois: number
  delta: number
  sessoes: number
  conversao: number
  ticket: number
  /** Receita de pedidos sem sessão: entra direto, sem fator. */
  fora: number
  /** Conversão aberta: produto, carrinho, checkout, compra e pedidos fora da ordem. Nulo se não dá para abrir. */
  etapas: number[] | null
}

/** Explica a mudança da receita entre dois períodos, em centavos que somam exatamente a diferença. */
export function decompor(a: Base, b: Base): Decomposicao {
  const sessoes: Fator = { a: a.etapas[0], b: b.etapas[0] }
  const ticket = taxa(a.receita, a.pedidos, b.receita, b.pedidos)
  const abre = [a, b].every((p) => p.pedidos === 0 || p.etapas[4] > 0)
  const conversao = abre
    ? [
        ...[1, 2, 3, 4].map((i) => taxa(a.etapas[i]!, a.etapas[i - 1]!, b.etapas[i]!, b.etapas[i - 1]!)),
        taxa(a.pedidos, a.etapas[4], b.pedidos, b.etapas[4]),
      ]
    : [taxa(a.pedidos, a.etapas[0], b.pedidos, b.etapas[0])]
  const [s, c, t] = contribuicoes([[sessoes], conversao, [ticket]])
  const soma = c!.reduce((x, y) => x + y, 0)
  const [fs, fc, ft] = fecharSoma([s![0]!, soma, t![0]!], b.receita - a.receita)
  return {
    antes: receitaTotal(a), depois: receitaTotal(b), delta: receitaTotal(b) - receitaTotal(a),
    sessoes: fs!, conversao: fc!, ticket: ft!, fora: b.receitaFora - a.receitaFora,
    etapas: abre ? fecharSoma(c!, fc!) : null,
  }
}

export type Causa = 'sessoes' | 'conversao' | 'ticket' | 'fora'
/** O fator que mais empurrou no sentido da mudança e o que mais segurou. */
export function causas(d: Decomposicao): { principal: Causa | null; contrapeso: Causa | null } {
  const lista = (['sessoes', 'conversao', 'ticket', 'fora'] as const).map((id) => ({ id, v: d[id] * Math.sign(d.delta) }))
  const maior = [...lista].sort((x, y) => y.v - x.v)
  const primeiro = maior[0]!, ultimo = maior.at(-1)!
  return { principal: primeiro.v > 0 ? primeiro.id : null, contrapeso: ultimo.v < 0 ? ultimo.id : null }
}

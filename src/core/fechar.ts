/**
 * Arredonda para inteiros cuja soma é exatamente `total` (maiores restos).
 * Os valores precisam somar `total`, a menos do erro de ponto flutuante.
 */
export function fecharSoma(valores: number[], total: number): number[] {
  const inteiros = valores.map((v) => Math.floor(v))
  if (!valores.length) return inteiros
  let falta = total - inteiros.reduce((s, v) => s + v, 0)
  const ordem = valores.map((v, i) => ({ i, resto: v - Math.floor(v) })).sort((a, b) => b.resto - a.resto || a.i - b.i)
  for (let n = 0; falta > 0; n = (n + 1) % ordem.length, falta--) inteiros[ordem[n]!.i]!++
  for (let n = ordem.length - 1; falta < 0; n = (n || ordem.length) - 1, falta++) inteiros[ordem[n]!.i]!--
  return inteiros
}

/** Reparte centavos na proporção dos pesos, sem perder nem criar centavo. */
export function repartir(total: number, pesos: number[]): number[] {
  const soma = pesos.reduce((s, p) => s + p, 0)
  return fecharSoma(pesos.map((p) => (soma > 0 ? (total * p) / soma : total / pesos.length)), total)
}

import { useEffect, useRef, useState } from 'react'

/** Largura real do elemento, para o SVG ser desenhado em pixels e o texto não encolher no celular. */
export function useLargura<T extends HTMLElement>() {
  const ref = useRef<T>(null)
  const [largura, setLargura] = useState(0)
  useEffect(() => {
    const alvo = ref.current!
    const o = new ResizeObserver(() => setLargura(alvo.clientWidth))
    o.observe(alvo)
    setLargura(alvo.clientWidth)
    return () => o.disconnect()
  }, [])
  return [ref, largura] as const
}

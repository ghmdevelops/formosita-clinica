/**
 * Limite de pedidos por origem (em memoria, por instancia do servidor): segura quem tenta encher a agenda de reservas falsas.
 * Nao e uma garantia absoluta (outra instancia tem a sua propria contagem), mas barra o uso abusivo comum.
 */
const hits = new Map<string, number[]>();

/** true = passou do limite (`max` pedidos em `windowMs`); false = pode seguir e o pedido ja foi contado. */
export function tooMany(key: string, max: number, windowMs: number, now = Date.now()): boolean {
  const recent = (hits.get(key) ?? []).filter((at) => at > now - windowMs);
  if (recent.length >= max) {
    hits.set(key, recent);
    return true;
  }
  hits.set(key, [...recent, now]);
  if (hits.size > 2000) for (const [other, list] of hits) if (!list.some((at) => at > now - windowMs)) hits.delete(other);
  return false;
}

/**
 * Pix "copia e cola" (BR Code estatico do Banco Central) com valor opcional. Funcao pura, sem rede: o QR Code e o
 * texto sao gerados no aparelho e o dinheiro cai direto na conta da chave informada.
 */

const field = (id: string, value: string): string => `${id}${String(value.length).padStart(2, "0")}${value}`;

/** CRC16/CCITT-FALSE exigido pelo BR Code (polinomio 0x1021, inicio 0xFFFF), em 4 letras hexadecimais. */
export function crc16(text: string): string {
  let crc = 0xffff;
  for (let i = 0; i < text.length; i++) {
    crc ^= text.charCodeAt(i) << 8;
    for (let bit = 0; bit < 8; bit++) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
  }
  return crc.toString(16).toUpperCase().padStart(4, "0");
}

/** Nome e cidade do recebedor: maiusculas, sem acentos nem simbolos, nos limites do padrao. */
const plain = (text: string, max: number): string =>
  text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^A-Za-z0-9 ]/g, "")
    .toUpperCase()
    .trim()
    .slice(0, max);

export interface PixInput {
  /** Chave Pix (CPF/CNPJ so com digitos, e-mail, telefone com +55 ou chave aleatoria). */
  key: string;
  /** Nome do recebedor (ate 25 caracteres). */
  name: string;
  /** Cidade do recebedor (ate 15 caracteres). */
  city: string;
  /** Centavos; sem valor, quem paga digita. */
  amount?: number;
  /** Identificador da cobranca (letras e numeros, ate 25). */
  txid?: string;
}

export function pixPayload({ key, name, city, amount, txid }: PixInput): string {
  const reference = (txid ?? "").replace(/[^A-Za-z0-9]/g, "").slice(0, 25) || "***";
  const body =
    field("00", "01") +
    field("26", field("00", "br.gov.bcb.pix") + field("01", key.trim())) +
    field("52", "0000") +
    field("53", "986") +
    (amount && amount > 0 ? field("54", (amount / 100).toFixed(2)) : "") +
    field("58", "BR") +
    field("59", plain(name, 25) || "RECEBEDOR") +
    field("60", plain(city, 15) || "BRASIL") +
    field("62", field("05", reference)) +
    "6304";
  return body + crc16(body);
}

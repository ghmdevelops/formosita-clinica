/** Endereco: UFs, mascara de CEP e busca pelo CEP (servico publico ViaCEP). */
export const STATES = ["AC", "AL", "AP", "AM", "BA", "CE", "DF", "ES", "GO", "MA", "MT", "MS", "MG", "PA", "PB", "PR", "PE", "PI", "RJ", "RN", "RS", "RO", "RR", "SC", "SP", "SE", "TO"];

export const formatCep = (value: string): string => {
  const digits = value.replace(/\D/g, "").slice(0, 8);
  return digits.length > 5 ? `${digits.slice(0, 5)}-${digits.slice(5)}` : digits;
};

/** Preenche rua, bairro, cidade e UF pelo CEP. Se falhar (CEP inexistente ou sem internet), quem chamou deixa a pessoa digitar. */
export async function lookupCep(cep: string): Promise<{ street: string; neighborhood: string; city: string; state: string }> {
  const response = await fetch(`https://viacep.com.br/ws/${cep}/json/`);
  const data = (await response.json()) as { erro?: boolean; logradouro?: string; bairro?: string; localidade?: string; uf?: string };
  if (!response.ok || data.erro) throw new Error("CEP não encontrado.");
  return { street: data.logradouro ?? "", neighborhood: data.bairro ?? "", city: data.localidade ?? "", state: data.uf ?? "" };
}

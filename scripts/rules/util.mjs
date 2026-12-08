/** Utilidades puras compartilhadas pelo núcleo de regras. */

/** Erro de regra do PDF: ação não permitida. */
export class RuleError extends Error {
  /** @param {string} code @param {string} message */
  constructor(code, message) {
    super(message);
    this.name = "RuleError";
    this.code = code;
  }
}

/** Cópia profunda de dados JSON. */
export function clone(value) {
  return structuredClone(value);
}

/** Arredonda para o po inteiro mais próximo (.5 para cima) — D-17. */
export function roundPo(value) {
  return Math.floor(value + 0.5 + 1e-9);
}

/**
 * Congelamento profundo das tabelas do PDF: nenhuma regra pode alterar os dados por engano.
 */

/**
 * Congela o valor e tudo o que ele contém (objetos e listas). Primitivos voltam como estão.
 * @template T
 * @param {T} value
 * @returns {Readonly<T>}
 */
export function deepFreeze(value) {
  if (value !== null && typeof value === "object" && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const inner of Object.values(value)) deepFreeze(inner);
  }
  return value;
}

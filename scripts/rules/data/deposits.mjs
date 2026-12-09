/**
 * Regras numéricas dos depósitos da cidade. Fonte (v1.1): `A Casa Bancaria2.pdf` p.5 ("Depósitos": Quando
 * chegam, Renda, Capital dos depósitos, Perdas), p.3 (renda até 8%) e p.7 (Corrida grave: 14 descansos).
 * Os valores por nível (2.000/10.000/40.000 e renda 100/500/2.000) ficam em LEVELS (levels.mjs).
 *
 * DEPOSIT_RULES:
 *   baseIncomeRate ............. 5% dos depósitos guardados (tesoureiro comum ou sem tesoureiro — D-111)
 *   maxIncomeRate .............. aumentos de renda em porcentagem somam à base de 5%, até 8% (p.3)
 *   incomeCycleRests ........... renda a cada 7 descansos longos, contados da abertura (D-20)
 *   capitalMaxFraction ......... até metade dos depósitos como capital, somando todos os negócios
 *   panicNoIncomeRests ......... Corrida ao balcão grave: depósitos não rendem por 14 descansos
 *   arriveWhenLevel1Ready ...... depositados quando termina a montagem do nível 1
 *   upgradeReplacesNotAdds ..... ampliação: total sobe ao valor do novo nível (não soma)
 *   limitedByVaultCapacity ..... não excedem a capacidade do cofre; excedente aceito com cofre maior
 *                                (a capacidade limita depósitos e clientes; o ouro do fundador não conta)
 *   incomeNotAddedToDeposits ... a renda é do fundador: não é somada aos depósitos e não rende juros
 *   founderGoldEarnsNothing .... o ouro do fundador guardado no cofre não rende
 *   capitalLeavesVault ......... capital usado sai do cofre até o fim do negócio (não rende, não é roubado)
 *   payrollPaidByFounder ....... a folha é paga pelo fundador
 *   depositorsMoneyOnlyCapital . dinheiro dos depositantes só pode ser usado como capital
 *   lossesMustBeRepaid ......... perdas de depositantes viram dívida a repor/recuperar
 *   debtBlocksIncomeAndCapital . com dívida: sem renda e sem capital de depósitos
 *   normalAfterDebtNextPayment . quitada a dívida, tudo volta ao normal no próximo pagamento
 */
import { deepFreeze } from "./freeze.mjs";

export const DEPOSIT_RULES = deepFreeze({
  baseIncomeRate: 0.05,
  maxIncomeRate: 0.08,
  incomeCycleRests: 7,
  capitalMaxFraction: 0.5,
  panicNoIncomeRests: 14,
  arriveWhenLevel1Ready: true,
  upgradeReplacesNotAdds: true,
  limitedByVaultCapacity: true,
  incomeNotAddedToDeposits: true,
  founderGoldEarnsNothing: true,
  capitalLeavesVault: true,
  payrollPaidByFounder: true,
  depositorsMoneyOnlyCapital: true,
  lossesMustBeRepaid: true,
  debtBlocksIncomeAndCapital: true,
  normalAfterDebtNextPayment: true
});

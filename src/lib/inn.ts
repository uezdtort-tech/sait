/**
 * Валидация ИНН по контрольным цифрам (чистая функция, безопасна на клиенте и сервере).
 *
 * Алгоритм (приказ ФНС, методика расчёта контрольного числа):
 *  - 10-значный ИНН (юрлица): одна контрольная цифра, веса [2,4,10,3,5,9,4,6,8];
 *  - 12-значный ИНН (ИП и самозанятые): две контрольные цифры,
 *    веса [7,2,4,10,3,5,9,4,6,8] и [3,7,2,4,10,3,5,9,4,6,8].
 *
 * Используется:
 *  - клиент — inline-валидация поля ИНН при регистрации юрлица (auth-modal)
 *    и кондитера (onboarding);
 *  - сервер — src/lib/dadata.ts (verifyOrganization) перед запросом к DaData.
 *
 * Примечание: самозанятые (НПД) не зарегистрированы в ЕГРЮЛ/ЕГРИП, поэтому
 * для 12-значных ИНН checksum — единственная проверка, доступная без ФНС.
 */

export function validateInnChecksum(inn: string): boolean {
  if (!/^\d{10}$|^\d{12}$/.test(inn)) return false;

  // 10-digit INN (legal entities)
  if (inn.length === 10) {
    const weights = [2, 4, 10, 3, 5, 9, 4, 6, 8];
    let sum = 0;
    for (let i = 0; i < 9; i++) {
      sum += parseInt(inn[i], 10) * weights[i];
    }
    const control = sum % 11 % 10;
    return control === parseInt(inn[9], 10);
  }

  // 12-digit INN (individuals / ИП / самозанятые)
  const weights1 = [7, 2, 4, 10, 3, 5, 9, 4, 6, 8];
  let sum1 = 0;
  for (let i = 0; i < 10; i++) {
    sum1 += parseInt(inn[i], 10) * weights1[i];
  }
  const control1 = sum1 % 11 % 10;
  if (control1 !== parseInt(inn[10], 10)) return false;

  const weights2 = [3, 7, 2, 4, 10, 3, 5, 9, 4, 6, 8];
  let sum2 = 0;
  for (let i = 0; i < 11; i++) {
    sum2 += parseInt(inn[i], 10) * weights2[i];
  }
  const control2 = sum2 % 11 % 10;
  return control2 === parseInt(inn[11], 10);
}

/** Человекочитаемая причина невалидного ИНН (для inline-подсказки в формах). */
export function innValidationHint(inn: string): string | null {
  if (!inn) return null;
  if (!/^\d+$/.test(inn)) return "ИНН должен состоять только из цифр";
  if (inn.length < 10) return `Введите ${inn.length < 12 ? "ещё " + (10 - inn.length) + " цифр (юрлицо) или 12 (ИП/самозанятый)" : "цифры"}`;
  if (inn.length > 10 && inn.length < 12) return "ИНН: 10 цифр (ООО) или 12 (ИП/самозанятый)";
  if (!validateInnChecksum(inn)) return "Неверная контрольная сумма ИНН — проверьте цифры";
  return null;
}

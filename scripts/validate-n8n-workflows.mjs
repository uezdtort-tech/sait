#!/usr/bin/env node
/**
 * Валидатор n8n-воркфлоу для репозитория «Уездный кондитер».
 *
 * Проверяет каждый *.json в n8n-workflows/ (каноничная папка, монтируется
 * в контейнер n8n 2.49.5 как /imports):
 *   1. Корректный JSON; есть name (string, непустое), nodes (array), connections (object).
 *   2. Имена нод уникальны внутри воркфлоу.
 *   3. Все ссылки в connections ведут на существующие имена нод.
 *   4. Минимальные typeVersion для известных типов (цель — n8n 2.x):
 *      scheduleTrigger>=1.2, set>=3.4, webhook>=2, respondToWebhook>=1.4,
 *      httpRequest>=4.2, code>=2, if>=2, splitOut>=1, noOp>=1.
 *   5. Схема параметров актуальных версий:
 *      - scheduleTrigger@>=1.2: parameters.rule.interval[] (эталон: 01-abandoned-cart.json)
 *        либо parameters.triggerInterval (объект);
 *      - set@>=3.4: parameters.assignments.assignments[] (эталон: 26-conditera-event-bus.json).
 *
 * Запуск: node scripts/validate-n8n-workflows.mjs
 * Код возврата: 0 — все файлы OK, 1 — есть ошибки.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const WORKFLOWS_DIR = path.resolve(scriptDir, '..', 'n8n-workflows');

/** Минимальные typeVersion для известных типов нод (n8n 2.x). */
const MIN_TYPE_VERSIONS = {
  'n8n-nodes-base.scheduleTrigger': 1.2,
  'n8n-nodes-base.set': 3.4,
  'n8n-nodes-base.webhook': 2,
  'n8n-nodes-base.respondToWebhook': 1.4,
  'n8n-nodes-base.httpRequest': 4.2,
  'n8n-nodes-base.code': 2,
  'n8n-nodes-base.if': 2,
  'n8n-nodes-base.splitOut': 1,
  'n8n-nodes-base.noOp': 1,
};

function validateWorkflow(file, raw) {
  const errors = [];
  let wf;

  // --- 1. Корректный JSON и обязательные поля ---
  try {
    wf = JSON.parse(raw);
  } catch (e) {
    return [`${file}: некорректный JSON (${e.message})`];
  }
  if (typeof wf.name !== 'string' || wf.name.trim() === '') {
    errors.push(`${file}: поле "name" отсутствует или пустое`);
  }
  if (typeof wf.id !== 'string' || wf.id.trim() === '') {
    errors.push(`${file}: отсутствует стабильный id workflow (обязателен для импорта/синхронизации)`);
  }
  if (!Array.isArray(wf.nodes)) {
    errors.push(`${file}: поле "nodes" отсутствует или не массив`);
  }
  if (wf.connections === null || typeof wf.connections !== 'object' || Array.isArray(wf.connections)) {
    errors.push(`${file}: поле "connections" отсутствует или не объект`);
  }
  if (errors.length > 0) return errors;

  // --- 2. Имена нод: непустые и уникальные ---
  const names = new Set();
  const nodesByName = new Map();
  for (const node of wf.nodes) {
    const label = node && typeof node === 'object' ? node.name : node;
    if (!node || typeof node !== 'object') {
      errors.push(`${file}: элемент nodes[] не является объектом (${JSON.stringify(label)})`);
      continue;
    }
    if (typeof node.name !== 'string' || node.name.trim() === '') {
      errors.push(`${file}: нода без имени (type=${node.type ?? '?'})`);
      continue;
    }
    if (names.has(node.name)) {
      errors.push(`${file}: дублирующееся имя ноды "${node.name}"`);
    }
    names.add(node.name);
    nodesByName.set(node.name, node);
  }

  // --- 3. Ссылки в connections ведут на существующие ноды ---
  for (const [sourceName, outputs] of Object.entries(wf.connections ?? {})) {
    if (!names.has(sourceName)) {
      errors.push(`${file}: connections содержит ссылку из несуществующей ноды "${sourceName}"`);
      continue;
    }
    if (outputs === null || typeof outputs !== 'object') {
      errors.push(`${file}: connections["${sourceName}"] — не объект`);
      continue;
    }
    for (const [connType, branches] of Object.entries(outputs)) {
      if (!Array.isArray(branches)) {
        errors.push(`${file}: connections["${sourceName}"].${connType} — не массив`);
        continue;
      }
      branches.forEach((targets, outputIndex) => {
        if (!Array.isArray(targets)) {
          errors.push(
            `${file}: connections["${sourceName}"].${connType}[${outputIndex}] — не массив`,
          );
          return;
        }
        for (const target of targets) {
          if (!target || typeof target !== 'object' || typeof target.node !== 'string') {
            errors.push(
              `${file}: connections["${sourceName}"].${connType}[${outputIndex}] — элемент без поля "node"`,
            );
            continue;
          }
          if (!names.has(target.node)) {
            errors.push(
              `${file}: connections["${sourceName}"] (${connType}[${outputIndex}]) ведёт на несуществующую ноду "${target.node}"`,
            );
          }
        }
      });
    }
  }

  // --- 4 и 5. typeVersion и схемы параметров ---
  for (const node of wf.nodes) {
    if (!node || typeof node !== 'object' || typeof node.name !== 'string') continue;
    const label = `"${node.name}"`;
    const minVersion = MIN_TYPE_VERSIONS[node.type];
    if (minVersion === undefined) continue; // проверяем только известные типы

    const version = Number(node.typeVersion);
    if (!Number.isFinite(version)) {
      errors.push(`${file}: нода ${label} (${node.type}) — typeVersion=${JSON.stringify(node.typeVersion)} не число`);
      continue;
    }
    if (version < minVersion) {
      errors.push(
        `${file}: нода ${label} (${node.type}) — typeVersion ${node.typeVersion} < минимума ${minVersion} для n8n 2.x`,
      );
      continue;
    }

    const params = node.parameters ?? {};

    if (node.type === 'n8n-nodes-base.scheduleTrigger' && version >= 1.2) {
      const ruleInterval = params.rule?.interval;
      const triggerInterval = params.triggerInterval;
      const hasRuleShape = ruleInterval !== null && typeof ruleInterval === 'object' && Array.isArray(ruleInterval);
      const hasTriggerIntervalShape = triggerInterval !== null && typeof triggerInterval === 'object' && !Array.isArray(triggerInterval);
      if (!hasRuleShape && !hasTriggerIntervalShape) {
        errors.push(
          `${file}: нода ${label} (scheduleTrigger@${node.typeVersion}) — нет интервала расписания: ожидается parameters.rule.interval[] (эталон: 01-abandoned-cart.json) или parameters.triggerInterval (объект)`,
        );
      }
    }

    if (node.type === 'n8n-nodes-base.set' && version >= 3.4) {
      const assignments = params.assignments?.assignments;
      if (!Array.isArray(assignments)) {
        errors.push(
          `${file}: нода ${label} (set@${node.typeVersion}) — нет parameters.assignments.assignments[] (эталон: 26-conditera-event-bus.json); устаревшая схема values.string[]`,
        );
      }
    }
  }

  return errors;
}

// ===== main =====
let files;
try {
  files = fs.readdirSync(WORKFLOWS_DIR).filter((f) => f.endsWith('.json')).sort();
} catch (e) {
  console.error(`validate-n8n-workflows: не удалось прочитать ${WORKFLOWS_DIR}: ${e.message}`);
  process.exit(1);
}

console.log(`Валидация n8n-воркфлоу: ${WORKFLOWS_DIR} (${files.length} файл(ов))\n`);

let failed = 0;
const workflowIds = new Map();
for (const file of files) {
  let raw;
  try {
    raw = fs.readFileSync(path.join(WORKFLOWS_DIR, file), 'utf8');
  } catch (e) {
    console.log(`FAIL ${file}`);
    console.log(`     - файл не читается: ${e.message}`);
    failed += 1;
    continue;
  }
  const errors = validateWorkflow(file, raw);
  try {
    const id = JSON.parse(raw).id;
    if (typeof id === 'string' && id.trim() !== '') {
      const previous = workflowIds.get(id);
      if (previous) errors.push(`${file}: id workflow повторяется с ${previous}`);
      else workflowIds.set(id, file);
    }
  } catch {
    // validateWorkflow reports the JSON syntax error.
  }
  if (errors.length === 0) {
    console.log(`OK   ${file}`);
  } else {
    failed += 1;
    console.log(`FAIL ${file}`);
    for (const err of errors) console.log(`     - ${err}`);
  }
}

const passed = files.length - failed;
console.log('');
if (failed === 0) {
  console.log(`Итог: ${passed}/${files.length} OK — все воркфлоу валидны для n8n 2.x`);
  process.exit(0);
} else {
  console.log(`Итог: ${passed}/${files.length} OK, ${failed} FAIL — см. ошибки выше`);
  process.exit(1);
}

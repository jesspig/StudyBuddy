import fs from 'node:fs';
import { buildDomain } from '../../lib/domain.ts';
import { COMMON_ARGS, defineCliCommand, enumArg, stringArg } from '../../lib/command.ts';
import { appendJsonl, atomicWrite, readJsonl, readText } from '../../lib/store.ts';
import { CliError, EXIT } from '../../lib/exit.ts';
import { EvidenceGateError, scanBannedWords, validateCandidate } from '../../lib/evidence-gate.ts';
import { assertSlug } from '../../lib/util.ts';
import {
  EVOLVE_SKILL,
  evolveCandidatesFile,
  evolveExperienceFile,
  evolveRecordsFile,
} from '../../lib/paths.ts';

/**
 * 教师自我进化（决策 0002）。
 *
 * 两条纪律决定了这里的形状：
 * 1. 教师经验不进 state/。state/ 是学生的客观学习轨迹（程序正义层），
 *    本域只写 skills/study-buddy-evolve/records/，两者用引用键关联。
 * 2. records/ 是 append-only 事实层，只经 `evolve log` 写入；
 *    references/ 是派生层，由 `evolve rebuild` 全量重算且幂等。
 *    SKILL.md 始终不动——候选须人工审定后合入。
 *
 * 体验层信号不参与评分、不进掌握度、不宣称提升学习效率。
 */

export const DESCRIPTION = '教师自我进化（单技能演化）';

export const ACCEPTS = ['continued', 'interrupted', 'requested-change', 'switched', 'abandoned'] as const;
export const MIN_OCCURRENCES = 2;

export const USAGE: Record<string, string> = {
  log: '--topic <slug> --strategy <讲法> --accept <信号> --note "..." [--session-id X] [--card Y] [--cue C] [--lesson L] [--evidence E] [--confidence high|mid|low]',
  context: '输出已蒸馏的教学经验（会话开场加载）',
  rebuild: `由 records 重建 references（同一模式 ≥${MIN_OCCURRENCES} 次才进派生层）`,
};

export const HELP: Record<string, string> = {
  log: `log — 向 ${EVOLVE_SKILL}/records/observations.jsonl 追加一条教学观测。

参数：
  --topic       主题 slug，必填
  --strategy    讲法标记，描述「教师做了什么」，必填；小写字母/数字/连字符
                例：example-first / definition-first / contrast-table / analogy
  --accept      接受度信号，必填：${ACCEPTS.join(' | ')}
  --note        可观测行为，必填且非空。不写评价、推断、人格分类
  --session-id  引用键，指向 state/ 的会话 id，可选
  --card        引用键，指向 state/ 的卡片 id，可选

教学候选（新增记录）：--cue、--lesson、--evidence、--confidence 四类字段
  一旦给出其中任意一个，就必须四类齐全且非空；confidence 取 high/mid/low；
  evidence 须含可解析的 sessionId（s-...）或 cardId（k-NNNN）。
  未声明候选字段的纯观测沿用旧格式（R-03：老记录不追溯），但仍过禁用词闸门。
  grader/score/rubric/correct/rating/mastery 命中即退出 1，不写事实层。
  闸门只校验字段与禁用词，不判断学习成效；体验层信号不进评分与掌握度。

纪律（决策 0002）：
  - 本层是体验层，不写认知成效信号（对错/提示/尝试次数），那些按引用去 state/ 读
  - 禁止学习风格、左右脑、人格、智力等分类；只记可观测行为
  - 不得宣称提升学习效率
  - append-only，只经本命令写入；模型不得手写或删改任何一行

同一 (topic, strategy, accept) 由工具计数，达到 ${MIN_OCCURRENCES} 次即满足升格门槛。`,
  context: `context — 输出已蒸馏的教学经验，供会话开场加载。

读取 ${EVOLVE_SKILL}/references/teaching-experience.md 全文。
没有经验时返回空文本，不要凭印象编一条教法。`,
  rebuild: `rebuild — 由 records 全量重算 references，幂等。

按 (topic, strategy, accept) 聚合；count ≥ ${MIN_OCCURRENCES} 的模式进入
teaching-experience.md，未达门槛的写入 skill-candidates.md。
records/ 原文始终不动，SKILL.md 也始终不动——候选须人工审定后合入。
重建结果不写当前时间，因此同样 records 连续跑两次产物字节相同。
逐次微调累积的偏差，靠这个入口校准与回滚。`,
};

interface EvolveRecord {
  ts: string;
  topic: string;
  strategy: string;
  accept: string;
  note: string;
  sessionId: string | null;
  card: string | null;
  signature: string;
  count: number;
  cue?: string;
  lesson?: string;
  evidence?: string;
  confidence?: string;
}

function signatureOf(record: Pick<EvolveRecord, 'topic' | 'strategy' | 'accept'>): string {
  return [record.topic, record.strategy, record.accept].join('|');
}

/** 只在内容变化时写回，保证 rebuild 幂等。 */
function syncText(file: string, text: string): 'created' | 'rewritten' | 'unchanged' {
  const normalized = text.endsWith('\n') ? text : `${text}\n`;
  const current = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null;
  if (current === normalized) return 'unchanged';
  atomicWrite(file, normalized);
  return current === null ? 'created' : 'rewritten';
}

type Group = [string, EvolveRecord[]];

function renderExperience(records: readonly EvolveRecord[], promoted: readonly Group[]): string {
  const lines: string[] = [
    '# 教学经验',
    '',
    '> 派生文件：由 `study-buddy evolve rebuild` 从 records/ 全量重算，手改会在下次重建时被抹掉。',
    '> 体验层信号只用于教法选择：不进评分、不进掌握度、不宣称提升学习效率。',
    '> 禁止把偏好写成学习风格/人格/智力分类；只记可观测行为，带证据与日期，可被新证据推翻。',
    '',
  ];
  if (promoted.length === 0) {
    lines.push('（暂无达到门槛的经验）');
    return `${lines.join('\n')}\n`;
  }
  lines.push(`事实层最后一条：${records.at(-1)?.ts ?? '无记录'}`, '');
  for (const [signature, list] of promoted) {
    lines.push(`## ${signature}`);
    lines.push(`- 观测 count=${list.length}；证据：${list.slice(0, 3).map((r) => r.ts).join('、')}${list.length > 3 ? ' …' : ''}`);
    const refs = [...new Set(list.map((r) => [r.sessionId, r.card].filter(Boolean).join('/')).filter(Boolean))];
    lines.push(`- 引用键（指向 state/ 的客观轨迹）：${refs.length ? refs.slice(0, 3).join('、') : '无'}`);
    for (const record of list.slice(0, 2)) lines.push(`- 可观测行为：${record.note}`);
    lines.push('- 推翻条件：后续连续 2 次出现相反的接受度信号，或引用键对应的认知成效无改善。');
    lines.push('');
  }
  return `${lines.join('\n')}\n`;
}

function renderCandidates(pending: readonly Group[], promoted: readonly Group[]): string {
  const lines: string[] = [
    '# 候选改动（人审后才合入 SKILL.md）',
    '',
    '> 派生文件：由 `study-buddy evolve rebuild` 生成。AI 只产出候选，不直接改写生效规则。',
    '> 每条候选须写清：改哪条规则、依据哪几条观测、两条因变量分别预期什么变化、什么证据会推翻。',
    '',
    '## 已达门槛，待人工判定是否合入规则',
    '',
  ];
  if (promoted.length === 0) lines.push('（无）');
  for (const [signature, list] of promoted) {
    lines.push(`- ${signature}：count=${list.length}，证据 ${list.slice(0, 2).map((r) => r.ts).join('、')}`);
  }
  lines.push('', `## 未达门槛（count < ${MIN_OCCURRENCES}，只观察不升格）`, '');
  if (pending.length === 0) lines.push('（无）');
  for (const [signature, list] of pending) {
    lines.push(`- ${signature}：count=${list.length}，证据 ${list.slice(0, 2).map((r) => r.ts).join('、')}`);
  }
  return `${lines.join('\n')}\n`;
}

const logCommand = defineCliCommand({
  name: 'log',
  summary: '追加教学观测',
  usage: USAGE['log'] as string,
  help: HELP['log'] as string,
  args: {
    ...COMMON_ARGS,
    topic: stringArg('主题 slug', true),
    strategy: stringArg('讲法标记', true),
    accept: enumArg('接受度信号', ACCEPTS, true),
    note: stringArg('可观测行为', true),
    'session-id': stringArg('引用键：会话 id'),
    card: stringArg('引用键：卡片 id'),
    cue: stringArg('候选线索：触发该讲法的可观测情境'),
    lesson: stringArg('候选经验：教师做了什么'),
    evidence: stringArg('候选证据：含可解析的 sessionId 或 cardId'),
    confidence: stringArg('候选信心：high / mid / low，仅存档不进评分'),
  },
  run({ args, workspace }) {
    const topic = assertSlug(args.topic, 'topic');
    const strategy = (args.strategy ?? '').trim();
    if (!/^[a-z0-9-]+$/.test(strategy)) {
      throw new CliError(EXIT.USAGE, `--strategy 只能用小写字母/数字/连字符：${JSON.stringify(strategy)}`);
    }
    const accept = args.accept as string;
    if (!ACCEPTS.includes(accept as (typeof ACCEPTS)[number])) {
      throw new CliError(EXIT.USAGE, `--accept 非法：${JSON.stringify(accept)}；合法：${ACCEPTS.join(' | ')}`);
    }
    const note = (args.note ?? '').trim();
    if (!note) throw new CliError(EXIT.USAGE, '--note 不能为空；只写可观测行为');

    const cue = typeof args.cue === 'string' ? args.cue.trim() : undefined;
    const lesson = typeof args.lesson === 'string' ? args.lesson.trim() : undefined;
    const evidence = typeof args.evidence === 'string' ? args.evidence.trim() : undefined;
    const confidence = typeof args.confidence === 'string' ? args.confidence.trim().toLowerCase() : undefined;
    const candidateMode = [cue, lesson, evidence, confidence].some((value) => value !== undefined && value !== '');
    const gateIssues = [
      ...scanBannedWords(note, 'evolve log', 'note'),
      ...scanBannedWords(strategy, 'evolve log', 'strategy'),
    ];
    if (candidateMode) {
      gateIssues.push(...validateCandidate({ cue, lesson, evidence, confidence }, 'evolve log'));
    }
    if (gateIssues.length > 0) throw new EvidenceGateError(gateIssues);

    const sessionId = typeof args['session-id'] === 'string' ? args['session-id'] : null;
    const card = typeof args.card === 'string' ? args.card : null;
    const signature = signatureOf({ topic, strategy, accept });
    const file = evolveRecordsFile(workspace);
    const count = readJsonl<EvolveRecord>(file)
      .filter((record) => (record.signature ?? signatureOf(record)) === signature).length + 1;
    const ts = new Date().toISOString();
    const candidate = candidateMode ? { cue, lesson, evidence, confidence } : {};
    appendJsonl(file, { ts, topic, strategy, accept, note, sessionId, card, signature, count, ...candidate });
    return { topic, strategy, accept, signature, count, ts, promoted: count >= MIN_OCCURRENCES, ...candidate };
  },
});

const contextCommand = defineCliCommand({
  name: 'context',
  summary: '输出教学经验',
  usage: USAGE['context'] as string,
  help: HELP['context'] as string,
  args: { ...COMMON_ARGS },
  run({ workspace }) {
    const text = readText(evolveExperienceFile(workspace), '');
    return { found: text.trim().length > 0, chars: text.length, text };
  },
});

const rebuildCommand = defineCliCommand({
  name: 'rebuild',
  summary: '重建派生经验',
  usage: USAGE['rebuild'] as string,
  help: HELP['rebuild'] as string,
  args: { ...COMMON_ARGS },
  run({ workspace }) {
    const records = readJsonl<EvolveRecord>(evolveRecordsFile(workspace));
    const groups = new Map<string, EvolveRecord[]>();
    for (const record of records) {
      const key = record.signature ?? signatureOf(record);
      if (!groups.has(key)) groups.set(key, []);
      (groups.get(key) as EvolveRecord[]).push(record);
    }
    const promoted: Group[] = [...groups.entries()].filter(([, list]) => list.length >= MIN_OCCURRENCES);
    const pending: Group[] = [...groups.entries()].filter(([, list]) => list.length < MIN_OCCURRENCES);
    const experience = syncText(evolveExperienceFile(workspace), renderExperience(records, promoted));
    const candidates = syncText(evolveCandidatesFile(workspace), renderCandidates(pending, promoted));
    return {
      records: records.length,
      patterns: groups.size,
      promoted: promoted.length,
      pending: pending.length,
      experience,
      candidates,
    };
  },
});

export default buildDomain({
  name: 'evolve',
  description: DESCRIPTION,
  commands: { log: logCommand, context: contextCommand, rebuild: rebuildCommand },
  usage: USAGE,
});
